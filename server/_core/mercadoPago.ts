import crypto from "node:crypto";
import axios from "axios";
import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "../db";
import { creditTransactions, creditWallets, paymentWebhookEvents, payments, subscriptions, tenants } from "../../drizzle/schema";
import { ENV } from "./env";
import { EXTRA_CREDIT_PACKS, PLANS, type PlanId } from "./plans";

const api = axios.create({ baseURL: "https://api.mercadopago.com", timeout: 15_000 });
function auth() {
  if (!ENV.mercadoPagoAccessToken) throw new Error("MERCADO_PAGO_ACCESS_TOKEN não configurado");
  return { Authorization: `Bearer ${ENV.mercadoPagoAccessToken}` };
}
export function mercadoPagoConfigured() {
  return Boolean(
    ENV.mercadoPagoAccessToken &&
    ENV.mercadoPagoWebhookSecret &&
    ENV.appUrl
  );
}
export function makeExternalReference(tenantId: number, kind: string, detail: string) {
  return `nm:${tenantId}:${kind}:${detail}:${crypto.randomUUID()}`;
}

export async function createPreference(input: { tenantId: number; userId: number; kind: "plan" | "credits"; plan?: PlanId; creditPackId?: string }) {
  let title = ""; let amount = 0;
  if (input.kind === "plan" && input.plan) {
    const p = PLANS[input.plan]; title = `Plano ${p.displayName} - Notifique-me`; amount = p.monthlyPrice;
  } else {
    const p = EXTRA_CREDIT_PACKS.find((x) => x.id === input.creditPackId);
    if (!p) throw new Error("Pacote inválido");
    title = `${p.credits} créditos extras - Notifique-me`; amount = p.price;
  }
  const externalReference = makeExternalReference(input.tenantId, input.kind, input.plan || input.creditPackId || "");
  const payload = {
    items: [{ title, quantity: 1, unit_price: amount, currency_id: "BRL" }],
    external_reference: externalReference,
    notification_url: `${ENV.appUrl}/api/webhooks/mercado-pago`,
    back_urls: {
      success: `${ENV.appUrl}/subscription?payment=success`,
      pending: `${ENV.appUrl}/subscription?payment=pending`,
      failure: `${ENV.appUrl}/subscription?payment=failure`,
    },
    auto_return: "approved",
    metadata: { tenant_id: input.tenantId, kind: input.kind, plan: input.plan || null, credit_pack_id: input.creditPackId || null },
  };
  const { data } = await api.post("/checkout/preferences", payload, { headers: auth() });
  const db = await getDb();
  await db.insert(payments).values({
    tenantId: input.tenantId, userId: input.userId, kind: input.kind, plan: input.plan || null,
    creditPackId: input.creditPackId || null, amountCents: Math.round(amount * 100), externalReference,
    checkoutUrl: data.init_point || data.sandbox_init_point || null, rawPayload: data,
  });
  return { checkoutUrl: data.init_point || data.sandbox_init_point, externalReference };
}

export async function createRecurringSubscription(input: { tenantId: number; userId: number; plan: PlanId; payerEmail: string }) {
  const p = PLANS[input.plan]; const externalReference = makeExternalReference(input.tenantId, "subscription", input.plan);
  const payload = {
    reason: `Plano ${p.displayName} - Notifique-me`, external_reference: externalReference, payer_email: input.payerEmail,
    back_url: `${ENV.appUrl}/subscription`,
    auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: p.monthlyPrice, currency_id: "BRL" },
    status: "pending",
  };
  const { data } = await api.post("/preapproval", payload, { headers: auth() });
  const db = await getDb();
  await db.insert(payments).values({
    tenantId: input.tenantId, userId: input.userId, kind: "subscription", plan: input.plan,
    amountCents: Math.round(p.monthlyPrice * 100), externalReference, checkoutUrl: data.init_point || null, rawPayload: data,
  });
  await db.insert(subscriptions).values({
    tenantId: input.tenantId, plan: input.plan, status: String(data.status || "pending"), providerSubscriptionId: String(data.id || ""),
  }).onConflictDoUpdate({
    target: subscriptions.tenantId,
    set: { plan: input.plan, status: String(data.status || "pending"), providerSubscriptionId: String(data.id || ""), updatedAt: new Date() },
  });
  return { checkoutUrl: data.init_point, subscriptionId: data.id, externalReference };
}

export function verifyWebhookSignature(headers: Record<string, any>, dataId: string) {
  if (!ENV.mercadoPagoWebhookSecret) return !ENV.isProduction;
  const signature = String(headers["x-signature"] || ""); const requestId = String(headers["x-request-id"] || "");
  const parts = Object.fromEntries(signature.split(",").map((x) => x.trim().split("=")));
  if (!parts.ts || !parts.v1) return false;
  const manifestParts: string[] = [];
  if (dataId) manifestParts.push(`id:${dataId.toLowerCase()};`);
  if (requestId) manifestParts.push(`request-id:${requestId};`);
  manifestParts.push(`ts:${parts.ts};`);
  const manifest = manifestParts.join("");
  const expected = crypto.createHmac("sha256", ENV.mercadoPagoWebhookSecret).update(manifest).digest("hex");
  try { return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1)); } catch { return false; }
}

async function eventAlreadyProcessed(eventId: string) {
  const db = await getDb();
  return Boolean((await db.select({ id: paymentWebhookEvents.id }).from(paymentWebhookEvents).where(eq(paymentWebhookEvents.eventId, eventId)).limit(1))[0]);
}
async function markEventProcessed(eventId: string, eventType: string, payload: any) {
  const db = await getDb();
  await db.insert(paymentWebhookEvents).values({ provider: "mercado_pago", eventId, eventType, payload }).onConflictDoNothing({ target: paymentWebhookEvents.eventId });
}

export async function processPaymentNotification(paymentId: string, eventId: string, eventType: string, payload: any) {
  if (await eventAlreadyProcessed(eventId)) return { duplicate: true };
  const { data } = await api.get(`/v1/payments/${encodeURIComponent(paymentId)}`, { headers: auth() });
  const externalReference = String(data.external_reference || "");
  const db = await getDb();
  const base = (await db.select().from(payments).where(eq(payments.externalReference, externalReference)).limit(1))[0];
  if (!base) { await markEventProcessed(eventId, eventType, payload); return { ignored: true }; }

  const providerCurrency = String(data.currency_id || "").toUpperCase();
  const providerAmountCents = Math.round(Number(data.transaction_amount || 0) * 100);
  if (providerCurrency !== String(base.currency || "BRL").toUpperCase()) {
    throw new Error(`Moeda divergente no pagamento ${data.id}`);
  }
  if (providerAmountCents !== Number(base.amountCents)) {
    throw new Error(`Valor divergente no pagamento ${data.id}`);
  }

  // Cada renovação recorrente gera um novo pagamento no Mercado Pago.
  let local = base;
  if (base.providerPaymentId && String(base.providerPaymentId) !== String(data.id)) {
    const childReference = `${externalReference}:payment:${data.id}`;
    const existingChild = (await db.select().from(payments).where(eq(payments.externalReference, childReference)).limit(1))[0];
    if (existingChild) local = existingChild;
    else {
      const created = await db.insert(payments).values({
        tenantId: base.tenantId, userId: base.userId, kind: base.kind, plan: base.plan, creditPackId: base.creditPackId,
        amountCents: Math.round(Number(data.transaction_amount || base.amountCents / 100) * 100),
        status: "pending", providerPaymentId: String(data.id), externalReference: childReference, rawPayload: data,
      }).returning();
      local = created[0];
    }
  }

  const status = String(data.status || "pending");
  const priorStatus = String(local.status || "pending");
  const transitioned = await db.update(payments).set({
    providerPaymentId: String(data.id), status, paidAt: status === "approved" ? new Date(data.date_approved || Date.now()) : local.paidAt,
    rawPayload: data, updatedAt: new Date(),
  }).where(and(eq(payments.id, local.id), ne(payments.status, status))).returning({ id: payments.id });
  const statusChanged = transitioned.length > 0;

  if (status === "approved" && priorStatus !== "approved" && statusChanged) {
    if (local.kind === "credits" && local.creditPackId) {
      const pack = EXTRA_CREDIT_PACKS.find((x) => x.id === local.creditPackId);
      if (pack) {
        const wallet = await db.insert(creditWallets).values({ tenantId: local.tenantId, balance: pack.credits })
          .onConflictDoUpdate({ target: creditWallets.tenantId, set: { balance: sql`${creditWallets.balance} + ${pack.credits}`, updatedAt: new Date() } })
          .returning({ balance: creditWallets.balance });
        await db.insert(creditTransactions).values({ tenantId: local.tenantId, type: "purchase", amount: pack.credits, balanceAfter: wallet[0]?.balance || pack.credits, paymentId: local.id, description: `Compra ${pack.id}` });
      }
    }
    if ((local.kind === "plan" || local.kind === "subscription") && local.plan) {
      const tenant = (await db.select({ expiresAt: tenants.subscriptionExpiresAt }).from(tenants).where(eq(tenants.id, local.tenantId)).limit(1))[0];
      const now = new Date(); const current = tenant?.expiresAt ? new Date(tenant.expiresAt) : now;
      const start = current > now ? current : now; const end = new Date(start); end.setMonth(end.getMonth() + 1);
      await db.update(tenants).set({ plan: local.plan, status: "active", subscriptionExpiresAt: end, updatedAt: now }).where(eq(tenants.id, local.tenantId));
      await db.insert(subscriptions).values({ tenantId: local.tenantId, plan: local.plan, status: "active", currentPeriodStart: start, currentPeriodEnd: end, nextBillingAt: end })
        .onConflictDoUpdate({ target: subscriptions.tenantId, set: { plan: local.plan, status: "active", currentPeriodStart: start, currentPeriodEnd: end, nextBillingAt: end, updatedAt: now } });
    }
  }

  if (["refunded", "charged_back"].includes(status) && priorStatus === "approved" && statusChanged) {
    if (local.kind === "credits" && local.creditPackId) {
      const pack = EXTRA_CREDIT_PACKS.find((x) => x.id === local.creditPackId);
      if (pack) {
        const wallet = await db.insert(creditWallets).values({ tenantId: local.tenantId, balance: 0 })
          .onConflictDoUpdate({ target: creditWallets.tenantId, set: { balance: sql`GREATEST(0, ${creditWallets.balance} - ${pack.credits})`, updatedAt: new Date() } })
          .returning({ balance: creditWallets.balance });
        await db.insert(creditTransactions).values({ tenantId: local.tenantId, type: "refund", amount: -pack.credits, balanceAfter: wallet[0]?.balance || 0, paymentId: local.id, description: `Estorno ${pack.id}` });
      }
    } else if (local.kind === "plan" || local.kind === "subscription") {
      await db.update(tenants).set({ status: "suspended", updatedAt: new Date() }).where(eq(tenants.id, local.tenantId));
      await db.update(subscriptions).set({ status, updatedAt: new Date() }).where(eq(subscriptions.tenantId, local.tenantId));
    }
  }

  if (["rejected", "cancelled"].includes(status) && (local.kind === "subscription" || local.kind === "plan")) {
    const tenant = (await db.select({ expiresAt: tenants.subscriptionExpiresAt }).from(tenants).where(eq(tenants.id, local.tenantId)).limit(1))[0];
    if (!tenant?.expiresAt || new Date(tenant.expiresAt) <= new Date()) {
      await db.update(tenants).set({ status: "suspended", updatedAt: new Date() }).where(eq(tenants.id, local.tenantId));
    }
    await db.update(subscriptions).set({ status, updatedAt: new Date() }).where(eq(subscriptions.tenantId, local.tenantId));
  }

  await markEventProcessed(eventId, eventType, payload);
  return { status };
}


export async function processAuthorizedPaymentNotification(invoiceId: string, eventId: string, eventType: string, payload: any) {
  if (await eventAlreadyProcessed(eventId)) return { duplicate: true };
  const { data } = await api.get(`/authorized_payments/${encodeURIComponent(invoiceId)}`, { headers: auth() });
  const paymentId = String(data?.payment?.id || data?.payment_id || "");
  if (paymentId) {
    await processPaymentNotification(paymentId, `${eventId}:payment`, "payment", payload);
  }
  await markEventProcessed(eventId, eventType, { ...payload, authorizedPayment: data });
  return { status: String(data?.status || "processed"), paymentId: paymentId || null };
}

export async function processSubscriptionNotification(subscriptionId: string, eventId: string, eventType: string, payload: any) {
  if (await eventAlreadyProcessed(eventId)) return { duplicate: true };
  const { data } = await api.get(`/preapproval/${encodeURIComponent(subscriptionId)}`, { headers: auth() });
  const db = await getDb();
  const row = (await db.select().from(subscriptions).where(eq(subscriptions.providerSubscriptionId, String(data.id))).limit(1))[0];
  if (!row) { await markEventProcessed(eventId, eventType, payload); return { ignored: true }; }
  const status = String(data.status || "pending");
  await db.update(subscriptions).set({ status, canceledAt: status === "cancelled" ? new Date() : row.canceledAt, updatedAt: new Date() }).where(eq(subscriptions.id, row.id));
  if (["cancelled", "paused"].includes(status)) {
    const tenant = (await db.select({ expiresAt: tenants.subscriptionExpiresAt }).from(tenants).where(eq(tenants.id, row.tenantId)).limit(1))[0];
    if (!tenant?.expiresAt || new Date(tenant.expiresAt) <= new Date()) await db.update(tenants).set({ status: "suspended", updatedAt: new Date() }).where(eq(tenants.id, row.tenantId));
  }
  await markEventProcessed(eventId, eventType, payload);
  return { status };
}
