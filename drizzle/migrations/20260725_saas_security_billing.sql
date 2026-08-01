-- Notifique-me: segurança de aparelhos, faturamento e créditos extras
-- Migração aditiva: não remove nem altera dados existentes.

CREATE TABLE IF NOT EXISTS "admin_security" (
  "userId" integer PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
  "authorizationKeyHash" text NOT NULL,
  "keyCreatedAt" timestamp NOT NULL DEFAULT NOW(),
  "failedAttempts" integer NOT NULL DEFAULT 0,
  "lockedUntil" timestamp,
  "updatedAt" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "trusted_devices" (
  "id" SERIAL PRIMARY KEY,
  "userId" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "tokenHash" text NOT NULL UNIQUE,
  "deviceName" varchar(160),
  "userAgent" text,
  "ipAddress" varchar(64),
  "createdAt" timestamp NOT NULL DEFAULT NOW(),
  "lastSeenAt" timestamp NOT NULL DEFAULT NOW(),
  "revokedAt" timestamp
);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_user ON trusted_devices("userId");

CREATE TABLE IF NOT EXISTS "security_events" (
  "id" SERIAL PRIMARY KEY,
  "userId" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "eventType" varchar(80) NOT NULL,
  "ipAddress" varchar(64),
  "userAgent" text,
  "metadata" json DEFAULT '{}'::json,
  "createdAt" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "subscriptions" (
  "id" SERIAL PRIMARY KEY,
  "tenantId" integer NOT NULL UNIQUE REFERENCES "tenants"("id") ON DELETE CASCADE,
  "plan" plan NOT NULL,
  "status" varchar(32) NOT NULL DEFAULT 'pending',
  "provider" varchar(32) NOT NULL DEFAULT 'mercado_pago',
  "providerSubscriptionId" varchar(160),
  "currentPeriodStart" timestamp,
  "currentPeriodEnd" timestamp,
  "nextBillingAt" timestamp,
  "canceledAt" timestamp,
  "createdAt" timestamp NOT NULL DEFAULT NOW(),
  "updatedAt" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "payments" (
  "id" SERIAL PRIMARY KEY,
  "tenantId" integer NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "userId" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "kind" varchar(32) NOT NULL,
  "plan" plan,
  "creditPackId" varchar(64),
  "amountCents" integer NOT NULL,
  "currency" varchar(8) NOT NULL DEFAULT 'BRL',
  "status" varchar(32) NOT NULL DEFAULT 'pending',
  "provider" varchar(32) NOT NULL DEFAULT 'mercado_pago',
  "providerPaymentId" varchar(160) UNIQUE,
  "externalReference" varchar(160) NOT NULL UNIQUE,
  "checkoutUrl" text,
  "paidAt" timestamp,
  "rawPayload" json DEFAULT '{}'::json,
  "createdAt" timestamp NOT NULL DEFAULT NOW(),
  "updatedAt" timestamp NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_tenant ON payments("tenantId", "createdAt");

CREATE TABLE IF NOT EXISTS "credit_wallets" (
  "tenantId" integer PRIMARY KEY REFERENCES "tenants"("id") ON DELETE CASCADE,
  "balance" integer NOT NULL DEFAULT 0,
  "updatedAt" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "credit_transactions" (
  "id" SERIAL PRIMARY KEY,
  "tenantId" integer NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "type" varchar(32) NOT NULL,
  "amount" integer NOT NULL,
  "balanceAfter" integer NOT NULL,
  "paymentId" integer REFERENCES "payments"("id") ON DELETE SET NULL,
  "description" text,
  "createdAt" timestamp NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_credit_transactions_tenant ON credit_transactions("tenantId", "createdAt");

CREATE TABLE IF NOT EXISTS "payment_webhook_events" (
  "id" SERIAL PRIMARY KEY,
  "provider" varchar(32) NOT NULL,
  "eventId" varchar(180) NOT NULL UNIQUE,
  "eventType" varchar(80),
  "payload" json DEFAULT '{}'::json,
  "processedAt" timestamp NOT NULL DEFAULT NOW()
);
