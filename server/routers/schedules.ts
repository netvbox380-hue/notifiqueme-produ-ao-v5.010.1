import { z } from "zod";
import { router, adminOnlyProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { schedules, notifications, deliveries, logs, feedbackPresets, adminMarketingSegments, users, files } from "../../drizzle/schema";
import { and, eq, sql, desc, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { assertPlanFeature } from "../_core/planFeatures";
import { DEFAULT_FEEDBACK_PRESETS } from "../data/defaultFeedbackPresets";
import { resolveRecipientIds } from "../_core/recipientScope";

/**
 * CRUD de schedules (executor do cron fica em system.runSchedules)
 */

async function resolveFeedbackSnapshot(db: any, actorId: number, tenantId: number, requestedSegment?: string) {
  let segment = requestedSegment?.trim() || "";
  if (!segment) {
    const [assigned] = await db.select({ segment: adminMarketingSegments.segment })
      .from(adminMarketingSegments)
      .where(eq(adminMarketingSegments.userId, actorId))
      .limit(1);
    segment = assigned?.segment || "generic";
  }
  const rows = await db.select().from(feedbackPresets)
    .where(and(
      eq(feedbackPresets.segment, segment),
      eq(feedbackPresets.active, true),
      sql`(${feedbackPresets.tenantId} = ${tenantId} OR ${feedbackPresets.tenantId} IS NULL)`
    ))
    .orderBy(feedbackPresets.tenantId, feedbackPresets.order);
  const custom = rows.filter((r: any) => Number(r.tenantId) === tenantId && Number(r.createdByUserId) === actorId);
  const selected = custom.length ? custom : rows.filter((r: any) => r.tenantId == null);
  if (!selected.length) {
    const fallbackSegment = DEFAULT_FEEDBACK_PRESETS.some((r) => r.segment === segment) ? segment : "generic";
    const defaults = DEFAULT_FEEDBACK_PRESETS.filter((r) => r.segment === fallbackSegment);
    return { segment: fallbackSegment, options: defaults.map((r) => ({ key: r.key, label: r.label, emoji: r.emoji })) };
  }
  return { segment, options: selected.map((r: any) => ({ key: String(r.key), label: String(r.label), emoji: String(r.emoji || "💬") })) };
}

function requireTenant(ctx: any): number {
  if (ctx.user?.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Apenas admin pode operar agendamentos deste tenant" });
  }
  const t = ctx.user?.tenantId;
  if (!t) throw new TRPCError({ code: "FORBIDDEN", message: "Sem tenant" });
  return t;
}

function resolveScheduleTenant(ctx: any, tenantId?: number | null): number {
  if (ctx.user?.role === "owner") {
    if (!tenantId) throw new TRPCError({ code: "BAD_REQUEST", message: "tenantId é obrigatório (owner deve informar)" });
    return Number(tenantId);
  }
  return requireTenant(ctx);
}

async function deleteScheduleById(db: any, tenantId: number, actorId: number, id: number) {
  await db
    .delete(schedules)
    .where(and(eq(schedules.id, id), eq(schedules.tenantId, tenantId), eq(schedules.createdBy, actorId)));
}

export const schedulesRouter = router({
  /**
   * Criar agendamento
   */
  create: adminOnlyProcedure
    .input(
      z.object({
        title: z.string().min(1),
        content: z.string().min(1),
        priority: z.enum(["normal", "important", "urgent"]).default("normal"),
        targetType: z.enum(["all", "users", "groups"]),
        targetIds: z.array(z.number()).default([]),
        imageUrl: z.string().optional(),
        feedbackSegment: z.string().min(1).max(80).optional(),
        scheduledFor: z.date(),
        recurrence: z.enum(["none", "hourly", "daily", "weekly", "monthly", "yearly"]).default("none"),
        tenantId: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const tenantId = resolveScheduleTenant(ctx, input.tenantId);
      if (ctx.user?.role !== "owner") await assertPlanFeature(tenantId, "scheduling");

      const actorId = Number(ctx.user.id);
      const nextRunAt = input.scheduledFor;
      const resolvedRecipients = await resolveRecipientIds({
        db,
        actor: { id: actorId, role: String(ctx.user.role || "") },
        tenantId,
        targetType: input.targetType,
        targetIds: input.targetIds,
        audience: "users",
      });
      if (!resolvedRecipients.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Nenhum destinatário válido no seu escopo" });
      const feedbackSnapshot = await resolveFeedbackSnapshot(db, actorId, tenantId, input.feedbackSegment);

      const result = await db
        .insert(schedules)
        .values({
          tenantId,
          title: input.title,
          content: input.content,
          priority: input.priority,
          createdBy: ctx.user.id,
          targetType: input.targetType,
          targetIds: input.targetIds,
          imageUrl: input.imageUrl,
          feedbackSegment: feedbackSnapshot.segment,
          feedbackOptions: feedbackSnapshot.options,
          scheduledFor: input.scheduledFor,
          recurrence: input.recurrence,
          nextRunAt,
          isActive: true,
        } as any)
        .returning({ id: schedules.id });

      return { success: true, id: result[0].id };
    }),

  /**
   * Listar agendamentos
   * ✅ compat: aceita {limit} OU sem input
   */
  list: adminOnlyProcedure
    .input(z.object({ limit: z.number().min(1).max(200).default(100), tenantId: z.number().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      const tenantId = resolveScheduleTenant(ctx, input?.tenantId);
      if (ctx.user?.role !== "owner") await assertPlanFeature(tenantId, "scheduling");
      const whereClause = ctx.user?.role === "owner"
        ? eq(schedules.tenantId, tenantId)
        : and(eq(schedules.tenantId, tenantId), eq(schedules.createdBy, Number(ctx.user.id)));

      const data = await db
        .select()
        .from(schedules)
        .where(whereClause as any)
        .orderBy(sql`${schedules.id} DESC`)
        .limit(input?.limit ?? 100);

      const totalRows = await db
        .select({ count: sql<number>`count(*)` })
        .from(schedules)
        .where(whereClause as any);

      return { data, total: Number(totalRows?.[0]?.count ?? 0) };
    }),

  /**
   * Ativar / desativar
   */
  toggle: adminOnlyProcedure
    .input(z.object({ id: z.number(), isActive: z.boolean(), tenantId: z.number().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const tenantId = resolveScheduleTenant(ctx, input.tenantId);
      if (ctx.user?.role !== "owner") await assertPlanFeature(tenantId, "scheduling");
      const whereClause = ctx.user?.role === "owner"
        ? and(eq(schedules.id, input.id), eq(schedules.tenantId, tenantId))
        : and(eq(schedules.id, input.id), eq(schedules.tenantId, tenantId), eq(schedules.createdBy, Number(ctx.user.id)));

      await db
        .update(schedules)
        .set({ isActive: input.isActive })
        .where(whereClause as any);

      return { success: true };
    }),

  /**
   * Atualizar agendamento (editar em qualquer circunstância)
   * - Permite editar mesmo após execução
   * - Por padrão, ao salvar volta para ATIVO e recalcula nextRunAt
   */
  update: adminOnlyProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().min(1),
        content: z.string().min(1),
        priority: z.enum(["normal", "important", "urgent"]).default("normal"),
        targetType: z.enum(["all", "users", "groups"]),
        targetIds: z.array(z.number()).default([]),
        imageUrl: z.string().optional(),
        feedbackSegment: z.string().min(1).max(80).optional(),
        scheduledFor: z.date(),
        recurrence: z.enum(["none", "hourly", "daily", "weekly", "monthly", "yearly"]).default("none"),
        // opcional: se quiser salvar como pausado
        isActive: z.boolean().optional(),
        tenantId: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const tenantId = resolveScheduleTenant(ctx, input.tenantId);
      if (ctx.user?.role !== "owner") await assertPlanFeature(tenantId, "scheduling");
      const whereClause = ctx.user?.role === "owner"
        ? and(eq(schedules.id, input.id), eq(schedules.tenantId, tenantId))
        : and(eq(schedules.id, input.id), eq(schedules.tenantId, tenantId), eq(schedules.createdBy, Number(ctx.user.id)));

      const found = await db
        .select({ id: schedules.id })
        .from(schedules)
        .where(whereClause as any)
        .limit(1);

      if (!found.length) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Agendamento não encontrado" });
      }

      const nextRunAt = input.scheduledFor;
      const actorId = Number(ctx.user.id);
      const resolvedRecipients = await resolveRecipientIds({
        db,
        actor: { id: actorId, role: String(ctx.user.role || "") },
        tenantId,
        targetType: input.targetType,
        targetIds: input.targetIds,
        audience: "users",
      });
      if (!resolvedRecipients.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Nenhum destinatário válido no seu escopo" });
      const feedbackSnapshot = await resolveFeedbackSnapshot(db, actorId, tenantId, input.feedbackSegment);

      await db
        .update(schedules)
        .set({
          title: input.title,
          content: input.content,
          priority: input.priority,
          targetType: input.targetType,
          targetIds: input.targetIds,
          imageUrl: input.imageUrl,
          feedbackSegment: feedbackSnapshot.segment,
          feedbackOptions: feedbackSnapshot.options,
          scheduledFor: input.scheduledFor,
          recurrence: input.recurrence,
          nextRunAt,
          isActive: input.isActive ?? true,
        } as any)
        .where(whereClause as any);

      return { success: true };
    }),


  timeline: adminOnlyProcedure
    .input(z.object({ id: z.number(), tenantId: z.number().optional() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      const tenantId = resolveScheduleTenant(ctx, input.tenantId);
      if (ctx.user?.role !== "owner") await assertPlanFeature(tenantId, "scheduling");
      const whereClause = ctx.user?.role === "owner"
        ? and(eq(schedules.id, input.id), eq(schedules.tenantId, tenantId))
        : and(eq(schedules.id, input.id), eq(schedules.tenantId, tenantId), eq(schedules.createdBy, Number(ctx.user.id)));

      const scheduleRow = await db
        .select()
        .from(schedules)
        .where(whereClause as any)
        .limit(1);

      if (!scheduleRow.length) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Agendamento não encontrado" });
      }

      const schedule = scheduleRow[0] as any;
      const items: any[] = [
        {
          type: "created",
          at: schedule.createdAt || schedule.scheduledFor,
          title: "Agendamento criado",
          description: `Recorrência: ${String(schedule.recurrence || "none")}`,
        },
      ];

      if (schedule.lastRunAt) {
        items.push({
          type: String(schedule.lastRunStatus || "processing"),
          at: schedule.lastRunAt,
          title: `Última execução: ${String(schedule.lastRunStatus || "processando").toUpperCase()}`,
          description: schedule.lastRunMessage || null,
        });
      }

      if (schedule.lastNotificationId) {
        const notif = await db
          .select({ id: notifications.id, title: notifications.title, createdAt: notifications.createdAt })
          .from(notifications)
          .where(and(
            eq(notifications.id, schedule.lastNotificationId),
            eq(notifications.tenantId, tenantId),
            ...(ctx.user?.role === "owner" ? [] : [eq(notifications.createdBy, Number(ctx.user.id))])
          ))
          .limit(1);

        const deliverySummary = await db
          .select({
            delivered: sql<number>`count(*)::int`,
            read: sql<number>`count(case when ${deliveries.isRead} = true then 1 end)::int`,
            failed: sql<number>`count(case when ${deliveries.status} = 'failed' then 1 end)::int`,
          })
          .from(deliveries)
          .innerJoin(users, eq(users.id, deliveries.userId))
          .where(and(
            eq(deliveries.tenantId, tenantId),
            eq(deliveries.notificationId, schedule.lastNotificationId),
            ...(ctx.user?.role === "owner" ? [] : [
              eq(users.tenantId, tenantId),
              eq(users.createdByAdminId, Number(ctx.user.id)),
            ])
          ));

        items.push({
          type: "notification",
          at: notif?.[0]?.createdAt || schedule.lastRunAt || schedule.scheduledFor,
          title: notif?.[0]?.title || `Mensagem #${schedule.lastNotificationId}`,
          description: `Envios: ${Number(deliverySummary?.[0]?.delivered ?? 0)} • Lidas: ${Number(deliverySummary?.[0]?.read ?? 0)} • Falhas: ${Number(deliverySummary?.[0]?.failed ?? 0)}`,
          notificationId: schedule.lastNotificationId,
        });
      }

      const logRows = await db
        .select({ id: logs.id, action: logs.action, details: logs.details, createdAt: logs.createdAt })
        .from(logs)
        .where(and(
          eq(logs.tenantId, tenantId),
          ...(ctx.user?.role === "owner" ? [] : [eq(logs.createdByAdminId, Number(ctx.user.id))]),
          eq(logs.entityType, "schedule"),
          eq(logs.entityId, input.id)
        ))
        .orderBy(desc(logs.createdAt))
        .limit(20);

      for (const row of logRows as any[]) {
        items.push({
          type: "log",
          at: row.createdAt,
          title: row.action || "LOG",
          description: row.details || null,
          logId: row.id,
        });
      }

      items.sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime());
      return { schedule, items };
    }),

  /**
   * Delete
   */
  delete: adminOnlyProcedure
    .input(z.object({ id: z.number(), tenantId: z.number().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const tenantId = resolveScheduleTenant(ctx, input.tenantId);
      if (ctx.user?.role !== "owner") await assertPlanFeature(tenantId, "scheduling");

      if (ctx.user?.role === "owner") {
        await db.delete(schedules).where(and(eq(schedules.id, input.id), eq(schedules.tenantId, tenantId), eq(schedules.createdBy, Number(ctx.user.id))));
      } else {
        await deleteScheduleById(db, tenantId, Number(ctx.user.id), input.id);
      }

      return { success: true };
    }),

  /**
   * Remove (compat)
   */
  remove: adminOnlyProcedure
    .input(z.object({ id: z.number(), tenantId: z.number().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const tenantId = resolveScheduleTenant(ctx, input.tenantId);
      if (ctx.user?.role !== "owner") await assertPlanFeature(tenantId, "scheduling");

      if (ctx.user?.role === "owner") {
        await db.delete(schedules).where(and(eq(schedules.id, input.id), eq(schedules.tenantId, tenantId), eq(schedules.createdBy, Number(ctx.user.id))));
      } else {
        await deleteScheduleById(db, tenantId, Number(ctx.user.id), input.id);
      }

      return { success: true };
    }),
});