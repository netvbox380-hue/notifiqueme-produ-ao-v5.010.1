import { z } from "zod";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { getTenantPlanLimits } from "../_core/credits";
import { DEFAULT_FEEDBACK_PRESETS } from "../data/defaultFeedbackPresets";
import { assertUserInScopeOrThrow, getResellerIdForUser } from "../_core/ownership";
import { adminMarketingSegments, feedbackPresets, marketingTemplates, users, tenants } from "../../drizzle/schema";

export const MARKETING_SEGMENTS = [
  "generic", "streaming", "oficina", "barbearia", "salao", "clinica",
  "odontologia", "estetica", "academia", "restaurante", "loja", "escola",
] as const;

function requireStaff(ctx: any) {
  if (!ctx.user || !["admin", "owner", "reseller"].includes(ctx.user.role)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Acesso administrativo necessário." });
  }
}

export const marketingRouter = router({
  segmentsCatalog: protectedProcedure.query(() => MARKETING_SEGMENTS),

  feedbackPresets: protectedProcedure
    .input(z.object({ segment: z.string().min(1).max(80), tenantId: z.number().optional() }))
    .query(async ({ ctx, input }) => {
      requireStaff(ctx);
      const db = await getDb();
      if (!db) return [];
      const tenantId = ctx.user.role === "owner" ? input.tenantId : ctx.user.tenantId;
      const rows = tenantId
        ? await db.select().from(feedbackPresets).where(and(eq(feedbackPresets.segment, input.segment), eq(feedbackPresets.active, true), or(eq(feedbackPresets.tenantId, tenantId), sql`${feedbackPresets.tenantId} IS NULL`))).orderBy(feedbackPresets.tenantId, feedbackPresets.order)
        : await db.select().from(feedbackPresets).where(and(eq(feedbackPresets.segment, input.segment), eq(feedbackPresets.active, true), sql`${feedbackPresets.tenantId} IS NULL`)).orderBy(feedbackPresets.order);
      const custom = rows.filter((r) =>
        r.tenantId === tenantId &&
        (ctx.user.role === "owner" || Number(r.createdByUserId) === Number(ctx.user.id))
      );
      const selected = custom.length ? custom : rows.filter((r) => r.tenantId == null);
      if (selected.length) return selected.map((r) => ({ id: r.id, segment: r.segment, key: r.key, label: r.label, emoji: r.emoji, order: r.order, tenantId: r.tenantId }));
      const defaults = DEFAULT_FEEDBACK_PRESETS.filter((r) => r.segment === input.segment);
      const fallback = defaults.length ? defaults : DEFAULT_FEEDBACK_PRESETS.filter((r) => r.segment === "generic");
      return fallback.map((r, index) => ({ id: -(index + 1), ...r, tenantId: null }));
    }),

  installDefaultFeedbackPresets: protectedProcedure.mutation(async ({ ctx }) => {
    requireStaff(ctx);
    if (ctx.user.role !== "owner") throw new TRPCError({ code: "FORBIDDEN", message: "Apenas o Owner pode instalar os padrões globais." });
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const existing = await db.select({ segment: feedbackPresets.segment, key: feedbackPresets.key }).from(feedbackPresets).where(sql`${feedbackPresets.tenantId} IS NULL`);
    const keys = new Set(existing.map((r) => `${r.segment}::${r.key}`));
    const missing = DEFAULT_FEEDBACK_PRESETS.filter((r) => !keys.has(`${r.segment}::${r.key}`));
    if (missing.length) await db.insert(feedbackPresets).values(missing.map((r) => ({ ...r, tenantId: null, createdByUserId: ctx.user.id, active: true })));
    return { success: true, inserted: missing.length, total: DEFAULT_FEEDBACK_PRESETS.length };
  }),

  saveFeedbackPresets: protectedProcedure
    .input(z.object({ tenantId: z.number().optional(), segment: z.string().min(1).max(80), options: z.array(z.object({ key: z.string().regex(/^[a-z0-9_]+$/).max(80), label: z.string().min(1).max(120), emoji: z.string().min(1).max(16) })).min(1).max(8) }))
    .mutation(async ({ ctx, input }) => {
      requireStaff(ctx);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const tenantId = ctx.user.role === "owner" ? input.tenantId : ctx.user.tenantId;
      if (!tenantId) throw new TRPCError({ code: "BAD_REQUEST", message: "Empresa não informada." });
      if (ctx.user.role === "reseller") throw new TRPCError({ code: "FORBIDDEN", message: "Revenda não altera reações diretamente." });
      await db.transaction(async (tx) => {
        await tx.delete(feedbackPresets).where(and(
          eq(feedbackPresets.tenantId, tenantId),
          eq(feedbackPresets.segment, input.segment),
          eq(feedbackPresets.createdByUserId, Number(ctx.user.id)),
        ));
        await tx.insert(feedbackPresets).values(input.options.map((o, index) => ({ tenantId, segment: input.segment, ...o, order: index + 1, active: true, createdByUserId: ctx.user.id })));
      });
      return { success: true };
    }),

  listAdmins: protectedProcedure.query(async ({ ctx }) => {
    requireStaff(ctx);
    if (ctx.user.role !== "owner" && ctx.user.role !== "reseller") return [];
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });

    if (ctx.user.role === "owner") {
      return db.select({ id: users.id, name: users.name, openId: users.openId, tenantId: users.tenantId })
        .from(users).where(eq(users.role, "admin")).orderBy(users.name);
    }

    const resellerId = await getResellerIdForUser(db, Number(ctx.user.id));
    return db.select({ id: users.id, name: users.name, openId: users.openId, tenantId: users.tenantId })
      .from(users)
      .innerJoin(tenants, eq(tenants.id, users.tenantId))
      .where(and(eq(users.role, "admin"), eq(tenants.resellerId as any, resellerId)))
      .orderBy(users.name);
  }),

  getAdminSegments: protectedProcedure.input(z.object({ userId: z.number().optional() })).query(async ({ ctx, input }) => {
    requireStaff(ctx);
    const target = input.userId ?? ctx.user.id;
    if (target !== ctx.user.id && ctx.user.role !== "owner" && ctx.user.role !== "reseller") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }
    const db = await getDb();
    if (!db) return [];
    if (target !== ctx.user.id) await assertUserInScopeOrThrow(db, ctx.user, target, ["admin"]);
    const rows = await db.select({ segment: adminMarketingSegments.segment }).from(adminMarketingSegments)
      .where(eq(adminMarketingSegments.userId, target));
    return rows.map((r) => r.segment);
  }),

  setAdminSegments: protectedProcedure.input(z.object({ userId: z.number(), segments: z.array(z.string().min(1).max(80)).max(12) })).mutation(async ({ ctx, input }) => {
    requireStaff(ctx);
    if (ctx.user.role !== "owner" && ctx.user.role !== "reseller") throw new TRPCError({ code: "FORBIDDEN" });
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    await assertUserInScopeOrThrow(db, ctx.user, input.userId, ["admin"]);
    await db.delete(adminMarketingSegments).where(eq(adminMarketingSegments.userId, input.userId));
    const unique = [...new Set(input.segments)];
    if (unique.length) await db.insert(adminMarketingSegments).values(unique.map((segment) => ({ userId: input.userId, segment })));
    return { success: true };
  }),

  list: protectedProcedure.query(async ({ ctx }) => {
    requireStaff(ctx);
    const db = await getDb();
    if (!db) return [];
    if (ctx.user.role === "owner") {
      return db.select().from(marketingTemplates).where(eq(marketingTemplates.active, true)).orderBy(sql`${marketingTemplates.updatedAt} DESC`);
    }
    const { limits } = await getTenantPlanLimits(ctx.user.tenantId!);
    const segments = await db.select({ segment: adminMarketingSegments.segment }).from(adminMarketingSegments)
      .where(eq(adminMarketingSegments.userId, ctx.user.id));
    const allowed = segments.map((x) => x.segment);
    const globalCondition = allowed.length
      ? and(eq(marketingTemplates.scope, "global"), inArray(marketingTemplates.segment, [...allowed, "generic"]))
      : and(eq(marketingTemplates.scope, "global"), eq(marketingTemplates.segment, "generic"));
    return db.select().from(marketingTemplates).where(and(
      eq(marketingTemplates.active, true),
      or(
        globalCondition,
        ...(limits.whiteLabel ? [and(
          eq(marketingTemplates.scope, "company"),
          eq(marketingTemplates.tenantId, ctx.user.tenantId!),
          eq(marketingTemplates.createdByUserId, ctx.user.id)
        )] : []),
        and(eq(marketingTemplates.scope, "personal"), eq(marketingTemplates.createdByUserId, ctx.user.id)),
      )
    )).orderBy(sql`${marketingTemplates.updatedAt} DESC`);
  }),

  create: protectedProcedure.input(z.object({
    scope: z.enum(["global", "company", "personal"]),
    segment: z.string().min(1).max(80).default("generic"),
    category: z.string().max(80).optional().nullable(),
    title: z.string().min(2).max(180),
    body: z.string().min(2).max(5000),
  })).mutation(async ({ ctx, input }) => {
    requireStaff(ctx);
    if (input.scope === "global" && ctx.user.role !== "owner") throw new TRPCError({ code: "FORBIDDEN", message: "Apenas o Owner cria modelos globais." });
    if (input.scope === "company" && !ctx.user.tenantId) throw new TRPCError({ code: "BAD_REQUEST", message: "Sem empresa vinculada." });
    if (ctx.user.role !== "owner" && ctx.user.tenantId) {
      const { limits } = await getTenantPlanLimits(ctx.user.tenantId);
      if (input.scope === "company" && !limits.whiteLabel) throw new TRPCError({ code: "FORBIDDEN", message: "Biblioteca da empresa disponível nos planos Pro e Business." });
      if (!limits.whiteLabel && input.segment !== "generic") throw new TRPCError({ code: "FORBIDDEN", message: "Segmentos especializados disponíveis nos planos Pro e Business." });
      if (!limits.whiteLabel && input.scope === "personal") {
        const dbCount = await getDb();
        if (dbCount) {
          const [countRow] = await dbCount.select({ value: sql<number>`count(*)` }).from(marketingTemplates).where(and(eq(marketingTemplates.createdByUserId, ctx.user.id), eq(marketingTemplates.scope, "personal"), eq(marketingTemplates.active, true)));
          if (Number(countRow?.value || 0) >= 15) throw new TRPCError({ code: "FORBIDDEN", message: "O plano Starter permite até 15 modelos pessoais." });
        }
      }
    }
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const [row] = await db.insert(marketingTemplates).values({
      tenantId: input.scope === "company" ? ctx.user.tenantId : null,
      createdByUserId: ctx.user.id,
      scope: input.scope,
      segment: input.segment,
      category: input.category || null,
      title: input.title,
      body: input.body,
    }).returning();
    return row;
  }),

  duplicatePersonal: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    requireStaff(ctx);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const [source] = await db.select().from(marketingTemplates).where(eq(marketingTemplates.id, input.id)).limit(1);
    if (!source) throw new TRPCError({ code: "NOT_FOUND" });
    const canReadSource = ctx.user.role === "owner" || source.scope === "global" || Number(source.createdByUserId) === Number(ctx.user.id);
    if (!canReadSource) throw new TRPCError({ code: "FORBIDDEN", message: "Modelo fora do seu escopo" });
    const [row] = await db.insert(marketingTemplates).values({
      tenantId: null, createdByUserId: ctx.user.id, scope: "personal", segment: source.segment,
      category: source.category, title: `${source.title} (cópia)`, body: source.body,
    }).returning();
    return row;
  }),

  remove: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    requireStaff(ctx);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const [row] = await db.select().from(marketingTemplates).where(eq(marketingTemplates.id, input.id)).limit(1);
    if (!row) return { success: true };
    const can = ctx.user.role === "owner" || Number(row.createdByUserId) === Number(ctx.user.id);
    if (!can) throw new TRPCError({ code: "FORBIDDEN" });
    await db.update(marketingTemplates).set({ active: false, updatedAt: new Date() }).where(eq(marketingTemplates.id, input.id));
    return { success: true };
  }),
});
