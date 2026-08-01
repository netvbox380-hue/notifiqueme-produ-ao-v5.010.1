import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { referralInvites, tenants, users } from "../../drizzle/schema";
import { hashPassword, isValidLoginIdOrEmail, isValidPassword } from "../_core/password";
import { assertRateLimit } from "../_core/rateLimit";
import { ENV } from "../_core/env";

const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=work.notifique_me.twa";
const tokenHash = (value: string) => createHash("sha256").update(value).digest("hex");
const requestIp = (req: any) => String(req?.headers?.["x-forwarded-for"] || req?.socket?.remoteAddress || "").split(",")[0].trim();

export const referralsRouter = router({
  createInvite: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "user") throw new TRPCError({ code: "FORBIDDEN", message: "Apenas usuários comuns podem indicar." });
    if (!ctx.user.tenantId || !ctx.user.createdByAdminId) throw new TRPCError({ code: "BAD_REQUEST", message: "Conta sem empresa responsável." });
    await assertRateLimit({ req: ctx.req, key: "referral.create", scope: String(ctx.user.id), limit: 10, windowMs: 24 * 60 * 60_000 });
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    // Defesa em profundidade: o usuário que indica precisa continuar vinculado
    // ao mesmo admin/tenant da sessão no momento em que o convite é criado.
    const [ownerAdmin] = await db.select({ id: users.id, tenantId: users.tenantId, role: users.role })
      .from(users)
      .where(and(
        eq(users.id, ctx.user.createdByAdminId),
        eq(users.tenantId, ctx.user.tenantId),
        eq(users.role, "admin"),
      ))
      .limit(1);
    if (!ownerAdmin) throw new TRPCError({ code: "FORBIDDEN", message: "Administrador responsável inválido." });

    const rawToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60_000);
    const [row] = await db.insert(referralInvites).values({
      tenantId: ctx.user.tenantId,
      adminId: ctx.user.createdByAdminId,
      inviterUserId: ctx.user.id,
      tokenHash: tokenHash(rawToken),
      status: "pending",
      expiresAt,
      createdAt: new Date(),
      updatedAt: new Date(),
    }).returning({ id: referralInvites.id });
    const base = (ENV.appUrl || `${ctx.req.protocol || "https"}://${ctx.req.get?.("host") || ""}`).replace(/\/$/, "");
    const inviteUrl = `${base}/convite/${rawToken}`;
    return { id: row.id, inviteUrl, playStoreUrl: PLAY_STORE_URL, iphoneUrl: inviteUrl, expiresAt };
  }),

  preview: publicProcedure.input(z.object({ token: z.string().min(20).max(200) })).query(async ({ ctx, input }) => {
    await assertRateLimit({ req: ctx.req, key: "referral.preview", scope: requestIp(ctx.req) || "unknown", limit: 60, windowMs: 60 * 60_000 });
    const db = await getDb(); if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const [invite] = await db.select().from(referralInvites).where(eq(referralInvites.tokenHash, tokenHash(input.token))).limit(1);
    if (!invite || invite.status === "revoked" || invite.status === "accepted" || invite.expiresAt < new Date()) throw new TRPCError({ code: "NOT_FOUND", message: "Convite inválido ou expirado." });
    if (!invite.openedAt) await db.update(referralInvites).set({ openedAt: new Date(), status: "opened", updatedAt: new Date() }).where(eq(referralInvites.id, invite.id));
    const [tenant] = await db.select({ name: tenants.name, brandName: tenants.brandName, brandLogoUrl: tenants.brandLogoUrl }).from(tenants).where(eq(tenants.id, invite.tenantId)).limit(1);
    const [inviter] = await db.select({ name: users.name }).from(users).where(eq(users.id, invite.inviterUserId)).limit(1);
    return { companyName: tenant?.brandName || tenant?.name || "Notifique-me", companyLogo: tenant?.brandLogoUrl || null, inviterName: inviter?.name || "um cliente", expiresAt: invite.expiresAt, playStoreUrl: PLAY_STORE_URL };
  }),

  accept: publicProcedure.input(z.object({ token: z.string().min(20).max(200), name: z.string().min(2).max(255), loginId: z.string().min(3).max(64), password: z.string().min(4).max(128), email: z.string().email().optional() })).mutation(async ({ ctx, input }) => {
    await assertRateLimit({ req: ctx.req, key: "referral.accept", scope: requestIp(ctx.req) || "unknown", limit: 8, windowMs: 60 * 60_000 });
    const openId = input.loginId.trim().toLowerCase();
    if (!isValidLoginIdOrEmail(openId) || !isValidPassword(input.password)) throw new TRPCError({ code: "BAD_REQUEST", message: "Usuário ou senha inválidos." });
    const db = await getDb(); if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db.transaction(async (tx) => {
      const [invite] = await tx.select().from(referralInvites).where(eq(referralInvites.tokenHash, tokenHash(input.token))).for("update").limit(1);
      if (!invite || invite.status === "accepted" || invite.status === "revoked" || invite.expiresAt < new Date()) throw new TRPCError({ code: "NOT_FOUND", message: "Convite inválido ou expirado." });

      // O convite não pode mudar de escopo por dados antigos ou inconsistentes.
      const [inviter] = await tx.select({ id: users.id })
        .from(users)
        .where(and(
          eq(users.id, invite.inviterUserId),
          eq(users.tenantId, invite.tenantId),
          eq(users.createdByAdminId, invite.adminId),
          eq(users.role, "user"),
        ))
        .limit(1);
      const [admin] = await tx.select({ id: users.id })
        .from(users)
        .where(and(
          eq(users.id, invite.adminId),
          eq(users.tenantId, invite.tenantId),
          eq(users.role, "admin"),
        ))
        .limit(1);
      if (!inviter || !admin) throw new TRPCError({ code: "FORBIDDEN", message: "Convite sem vínculo válido." });

      const exists = await tx.select({ id: users.id }).from(users).where(eq(users.openId, openId)).limit(1);
      if (exists.length) throw new TRPCError({ code: "CONFLICT", message: "Esse usuário já existe." });
      const [created] = await tx.insert(users).values({ tenantId: invite.tenantId, createdByAdminId: invite.adminId, openId, name: input.name.trim(), email: input.email?.trim().toLowerCase() || null, role: "user", loginMethod: "local", passwordHash: hashPassword(input.password), createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() } as any).returning({ id: users.id });
      await tx.update(referralInvites).set({ invitedUserId: created.id, recipientName: input.name.trim(), recipientEmail: input.email?.trim().toLowerCase() || null, status: "accepted", acceptedAt: new Date(), updatedAt: new Date() }).where(eq(referralInvites.id, invite.id));
      return { success: true, loginId: openId };
    });
  }),

  adminList: adminProcedure.query(async ({ ctx }) => {
    const db = await getDb(); if (!db) return [];
    if (!ctx.user.tenantId) return [];
    const rows = await db.select({ invite: referralInvites, inviterName: users.name }).from(referralInvites).leftJoin(users, eq(users.id, referralInvites.inviterUserId)).where(and(eq(referralInvites.tenantId, ctx.user.tenantId), eq(referralInvites.adminId, ctx.user.id))).orderBy(desc(referralInvites.createdAt));
    return rows.map(({ invite, inviterName }) => ({ ...invite, inviterName }));
  }),
});
