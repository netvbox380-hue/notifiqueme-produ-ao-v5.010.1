import { TRPCError } from "@trpc/server";
import { getTenantPlanLimits } from "./credits";
import type { PlanLimits } from "./plans";

export type PlanFeature = "scheduling" | "deliveryReports" | "engagementMetrics" | "apiAccess" | "webhooks" | "customDomain" | "prioritySupport" | "whiteLabel";

const labels: Record<PlanFeature, string> = {
  scheduling: "Agendamento de campanhas",
  deliveryReports: "Relatórios de entrega",
  engagementMetrics: "Métricas de abertura e cliques",
  apiAccess: "API de integração",
  webhooks: "Webhooks",
  customDomain: "Domínio personalizado",
  prioritySupport: "Suporte prioritário",
  whiteLabel: "White-label",
};

export async function assertPlanFeature(tenantId: number, feature: PlanFeature) {
  const { limits } = await getTenantPlanLimits(tenantId);
  if (!Boolean((limits as PlanLimits)[feature])) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `${labels[feature]} não está disponível no plano atual. Faça upgrade para continuar.`,
    });
  }
  return limits;
}
