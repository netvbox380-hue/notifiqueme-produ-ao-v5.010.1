import { and, eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { tenants, users } from "../../drizzle/schema";
import { PLANS, type PlanId } from "./plans";

export async function assertAdminLimit(
  db: any,
  tenantId: number,
  excludeUserId?: number,
) {
  const tenant = (
    await db
      .select({ plan: tenants.plan })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1)
  )[0];

  if (!tenant) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Tenant não encontrado",
    });
  }

  const planId = tenant.plan as PlanId;
  const plan = PLANS[planId];

  if (!plan) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `Plano inválido: ${String(tenant.plan)}`,
    });
  }

  const max = plan.maxAdmins;

  if (max === null) return;

  const where = excludeUserId
    ? and(
        eq(users.tenantId, tenantId),
        eq(users.role, "admin"),
        sql`${users.id} <> ${excludeUserId}`,
      )
    : and(
        eq(users.tenantId, tenantId),
        eq(users.role, "admin"),
      );

  const row = (
    await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(where)
  )[0];

  if (Number(row?.count || 0) >= max) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `O plano ${plan.displayName} permite no máximo ${max} administrador(es).`,
    });
  }
}
