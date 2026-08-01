import { and, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { groups, userGroups, users } from "../../drizzle/schema";
import { assertAudiencePolicy, normalizePositiveIds } from "./notificationPolicy";

export type RecipientAudience = "users" | "admins";
export type RecipientTargetType = "all" | "users" | "groups";

export type RecipientActor = {
  id: number;
  role: string;
};

/**
 * Fonte única de verdade para resolução de destinatários.
 *
 * Regras:
 * - admin: somente usuários que ele criou dentro do próprio tenant;
 * - owner: pode atingir usuários/admins do tenant informado conforme audience;
 * - grupos de admin: grupo E membros precisam pertencer ao mesmo admin;
 * - nunca confia apenas nos IDs enviados pelo frontend.
 */
export async function resolveRecipientIds(params: {
  db: any;
  actor: RecipientActor;
  tenantId: number;
  targetType: RecipientTargetType;
  targetIds?: number[];
  audience: RecipientAudience;
  strictExplicit?: boolean;
}): Promise<number[]> {
  const { db, actor, tenantId, targetType, audience } = params;
  const strictExplicit = params.strictExplicit !== false;
  const actorId = Number(actor.id);
  const actorRole = String(actor.role || "");
  const isOwner = actorRole === "owner";

  if (!Number.isInteger(actorId) || actorId <= 0 || !Number.isInteger(Number(tenantId)) || Number(tenantId) <= 0) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Escopo de destinatários inválido" });
  }

  // Hoje o envio operacional é feito por admin ou owner. Revenda possui painel próprio.
  if (!isOwner && actorRole !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Perfil sem permissão para enviar mensagens" });
  }

  assertAudiencePolicy({ actorRole, audience, targetType });
  const recipientRole = audience === "admins" ? "admin" : "user";

  if (targetType === "all") {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(
        isOwner
          ? and(eq(users.tenantId, tenantId), eq(users.role, recipientRole))
          : and(
              eq(users.tenantId, tenantId),
              eq(users.role, "user"),
              eq(users.createdByAdminId, actorId),
            ),
      );
    return uniqueIds(rows.map((row: any) => row.id));
  }

  const targetIds = normalizePositiveIds(params.targetIds ?? []);
  if (!targetIds.length) return [];

  if (targetType === "users") {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(
        isOwner
          ? and(
              eq(users.tenantId, tenantId),
              eq(users.role, recipientRole),
              inArray(users.id, targetIds),
            )
          : and(
              eq(users.tenantId, tenantId),
              eq(users.role, "user"),
              eq(users.createdByAdminId, actorId),
              inArray(users.id, targetIds),
            ),
      );
    const resolved = uniqueIds(rows.map((row: any) => row.id));
    if (strictExplicit && resolved.length !== targetIds.length) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Um ou mais destinatários estão fora do seu escopo" });
    }
    return resolved;
  }

  if (audience === "admins") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Grupos não são válidos para audiência de administradores" });
  }

  const allowedGroups = await db
    .select({ id: groups.id })
    .from(groups)
    .where(
      isOwner
        ? and(eq(groups.tenantId, tenantId), inArray(groups.id, targetIds))
        : and(
            eq(groups.tenantId, tenantId),
            eq(groups.createdByAdminId, actorId),
            inArray(groups.id, targetIds),
          ),
    );
  if (uniqueIds(allowedGroups.map((row: any) => row.id)).length !== targetIds.length) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Um ou mais grupos estão fora do seu escopo" });
  }

  const members = await db
    .select({ userId: userGroups.userId })
    .from(userGroups)
    .innerJoin(groups, eq(groups.id, userGroups.groupId))
    .innerJoin(users, eq(users.id, userGroups.userId))
    .where(
      isOwner
        ? and(
            inArray(groups.id, targetIds),
            eq(groups.tenantId, tenantId),
            eq(users.tenantId, tenantId),
            eq(users.role, "user"),
          )
        : and(
            inArray(groups.id, targetIds),
            eq(groups.tenantId, tenantId),
            eq(groups.createdByAdminId, actorId),
            eq(users.tenantId, tenantId),
            eq(users.role, "user"),
            eq(users.createdByAdminId, actorId),
          ),
    );

  return uniqueIds(members.map((row: any) => row.userId));
}

/**
 * Valida uma lista já resolvida (snapshot da fila) contra o escopo atual do ator.
 * Útil para jobs assíncronos: preserva os destinatários calculados no enqueue,
 * mas nunca confia cegamente em IDs gravados no payload.
 */
export async function validateExplicitRecipientIds(params: {
  db: any;
  actor: RecipientActor;
  tenantId: number;
  userIds: number[];
  audience: RecipientAudience;
}): Promise<number[]> {
  const requested = normalizePositiveIds(params.userIds ?? []);
  if (!requested.length) return [];

  return resolveRecipientIds({
    db: params.db,
    actor: params.actor,
    tenantId: params.tenantId,
    targetType: "users",
    targetIds: requested,
    audience: params.audience,
    strictExplicit: false,
  });
}

function uniqueIds(values: unknown[]): number[] {
  return Array.from(
    new Set(values.map(Number).filter((id) => Number.isInteger(id) && id > 0)),
  );
}
