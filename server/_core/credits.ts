
import { TRPCError } from "@trpc/server";
import { sql, eq } from "drizzle-orm";
import { getDb } from "../db";
import { tenants, tenantDailyUsage, creditWallets, creditTransactions } from "../../drizzle/schema";
import { PLANS, PlanId } from "./plans";

function utcDay(d = new Date()) {
  // YYYY-MM-DD in UTC
  return d.toISOString().slice(0, 10);
}

type DbExecutor = Awaited<ReturnType<typeof getDb>>;

export async function getTenantPlanLimits(tenantId: number, executor?: DbExecutor) {
  const db = executor ?? await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });

  const t = await db.select({ plan: tenants.plan }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const plan = (t?.[0]?.plan ?? "basic") as PlanId;
  const limits = PLANS[plan] ?? PLANS.basic;

  return { plan, limits };
}

export async function getCreditsUsageToday(tenantId: number, executor?: DbExecutor) {
  const db = executor ?? await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });

  const day = utcDay();
  const rows = await db
    .select({ creditsUsed: tenantDailyUsage.creditsUsed })
    .from(tenantDailyUsage)
    .where(sql`${tenantDailyUsage.tenantId} = ${tenantId} AND ${tenantDailyUsage.day} = ${day}`)
    .limit(1);

  return { day, creditsUsed: Number(rows?.[0]?.creditsUsed ?? 0) };
}

/**
 * Checks and consumes credits atomically.
 * - cost = number of deliveries that will be created
 */
export async function checkAndConsumeCredits(params: {
  tenantId: number;
  cost: number;
  executor?: DbExecutor;
}) {
  const { tenantId, cost, executor } = params;
  if (!Number.isFinite(cost) || cost <= 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Custo inválido" });
  const db = executor ?? await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });

  const consume = async (tx: any) => {
    const { limits, plan } = await getTenantPlanLimits(tenantId, tx);
    const day = utcDay();
    await tx.execute(sql`INSERT INTO tenant_daily_usage ("tenantId", day, "creditsUsed", "updatedAt") VALUES (${tenantId}, ${day}, 0, NOW()) ON CONFLICT ("tenantId", day) DO NOTHING`);
    await tx.execute(sql`INSERT INTO credit_wallets ("tenantId", balance, "updatedAt") VALUES (${tenantId}, 0, NOW()) ON CONFLICT ("tenantId") DO NOTHING`);

    const usageRows = await tx.execute(sql`SELECT "creditsUsed" FROM tenant_daily_usage WHERE "tenantId"=${tenantId} AND day=${day} FOR UPDATE`);
    const walletRows = await tx.execute(sql`SELECT balance FROM credit_wallets WHERE "tenantId"=${tenantId} FOR UPDATE`);
    const used = Number((usageRows as any)?.[0]?.creditsUsed ?? (usageRows as any)?.rows?.[0]?.creditsUsed ?? 0);
    const extraBalance = Number((walletRows as any)?.[0]?.balance ?? (walletRows as any)?.rows?.[0]?.balance ?? 0);
    const dailyAvailable = Math.max(0, limits.dailyCredits - used);
    const fromDaily = Math.min(cost, dailyAvailable);
    const fromExtra = cost - fromDaily;
    if (fromExtra > extraBalance) throw new TRPCError({ code: "BAD_REQUEST", message: `Créditos insuficientes. Disponível hoje: ${dailyAvailable + extraBalance} (${dailyAvailable} do plano + ${extraBalance} extras).` });

    if (fromDaily > 0) await tx.execute(sql`UPDATE tenant_daily_usage SET "creditsUsed"="creditsUsed"+${fromDaily}, "updatedAt"=NOW() WHERE "tenantId"=${tenantId} AND day=${day}`);
    let balanceAfter = extraBalance;
    if (fromExtra > 0) {
      balanceAfter = extraBalance - fromExtra;
      await tx.execute(sql`UPDATE credit_wallets SET balance=${balanceAfter}, "updatedAt"=NOW() WHERE "tenantId"=${tenantId}`);
      await tx.insert(creditTransactions).values({ tenantId, type: "consumption", amount: -fromExtra, balanceAfter, description: `Complemento de ${fromExtra} crédito(s) após limite diário` });
    }
    const newUsed = used + fromDaily;
    return { allowed:true, plan, day, used:newUsed, limit:limits.dailyCredits, remaining:Math.max(0,limits.dailyCredits-newUsed), extraUsed:fromExtra, extraBalance:balanceAfter };
  };

  if (executor) return consume(db);
  return (db as any).transaction((tx:any)=>consume(tx));
}

