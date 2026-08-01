import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

export async function ensureSchema(db: PostgresJsDatabase<any>) {
  // Adiciona colunas sem quebrar dados
  await db.execute(sql`
    ALTER TABLE IF EXISTS users
      ADD COLUMN IF NOT EXISTS "createdByAdminId" integer;
  `);

  // Login com usuário + senha (hash). Não apaga dados.
  await db.execute(sql`
    ALTER TABLE IF EXISTS users
      ADD COLUMN IF NOT EXISTS "passwordHash" text;
  `);

  await db.execute(sql`
    ALTER TABLE IF EXISTS groups
      ADD COLUMN IF NOT EXISTS "createdByAdminId" integer;
  `);

  await db.execute(sql`
    ALTER TABLE IF EXISTS deliveries
      ADD COLUMN IF NOT EXISTS "feedback" text,
      ADD COLUMN IF NOT EXISTS "feedbackAt" timestamp;
  `);

  // Índices básicos (performance/isolamento)
  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_users_tenant_createdBy ON users("tenantId","createdByAdminId");`
  );
  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_groups_tenant_createdBy ON groups("tenantId","createdByAdminId");`
  );
  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_deliveries_user ON deliveries("userId","notificationId");`
  );
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_notifications_tenant_createdby ON notifications("tenantId", "createdBy", "createdAt");`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_schedules_tenant_createdby ON schedules("tenantId", "createdBy", id);`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_files_tenant_uploadedby ON files("tenantId", "uploadedBy", id);`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_logs_tenant_createdby ON logs("tenantId", "createdByAdminId", "createdAt");`);

  await db.execute(sql`
    ALTER TABLE IF EXISTS tenants
      ADD COLUMN IF NOT EXISTS "brandName" varchar(255),
      ADD COLUMN IF NOT EXISTS "brandLogoUrl" varchar(500),
      ADD COLUMN IF NOT EXISTS "brandPrimaryColor" varchar(32),
      ADD COLUMN IF NOT EXISTS "supportPhone" varchar(64),
      ADD COLUMN IF NOT EXISTS "pixKey" varchar(255),
      ADD COLUMN IF NOT EXISTS "mercadoPagoLink" varchar(500),
      ADD COLUMN IF NOT EXISTS "resellerId" integer;
  `);

  await db.execute(sql`
    ALTER TABLE IF EXISTS notifications
      ADD COLUMN IF NOT EXISTS "scheduleId" integer;
  `);

  await db.execute(sql`
    ALTER TABLE IF EXISTS push_subscriptions
      ADD COLUMN IF NOT EXISTS "tenantId" integer;
  `);
  await db.execute(sql`
    UPDATE push_subscriptions ps SET "tenantId" = u."tenantId"
    FROM users u WHERE ps."userId" = u.id AND ps."tenantId" IS NULL;
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_push_subscriptions_tenant_user ON push_subscriptions("tenantId", "userId");`);



  // Garante novos valores do enum recurrence para bancos antigos
  await db.execute(sql`
    DO $$
    BEGIN
      ALTER TYPE recurrence ADD VALUE IF NOT EXISTS 'hourly';
      ALTER TYPE recurrence ADD VALUE IF NOT EXISTS 'yearly';
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END
    $$;
  `);

  await db.execute(sql`
    ALTER TABLE IF EXISTS schedules
      ADD COLUMN IF NOT EXISTS "lastExecutedAt" timestamp,
      ADD COLUMN IF NOT EXISTS "lastRunAt" timestamp,
      ADD COLUMN IF NOT EXISTS "lastRunStatus" varchar(24),
      ADD COLUMN IF NOT EXISTS "lastRunMessage" text,
      ADD COLUMN IF NOT EXISTS "lastNotificationId" integer,
      ADD COLUMN IF NOT EXISTS "lastTargetCount" integer DEFAULT 0,
      ADD COLUMN IF NOT EXISTS "lastSuccessCount" integer DEFAULT 0,
      ADD COLUMN IF NOT EXISTS "lastFailureCount" integer DEFAULT 0;
  `);

  // Reações configuráveis por segmento
  await db.execute(sql`
    ALTER TABLE IF EXISTS notifications
      ADD COLUMN IF NOT EXISTS "feedbackSegment" varchar(80) NOT NULL DEFAULT 'generic',
      ADD COLUMN IF NOT EXISTS "feedbackOptions" json DEFAULT '[]'::json;
  `);

  await db.execute(sql`
    ALTER TABLE IF EXISTS schedules
      ADD COLUMN IF NOT EXISTS "feedbackSegment" varchar(80) NOT NULL DEFAULT 'generic',
      ADD COLUMN IF NOT EXISTS "feedbackOptions" json DEFAULT '[]'::json;
  `);

  await db.execute(sql`
    ALTER TABLE IF EXISTS deliveries
      ALTER COLUMN "feedback" TYPE text USING "feedback"::text;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "feedback_presets" (
      "id" SERIAL PRIMARY KEY,
      "tenantId" integer REFERENCES "tenants"("id") ON DELETE CASCADE,
      "segment" varchar(80) NOT NULL DEFAULT 'generic',
      "key" varchar(80) NOT NULL,
      "label" varchar(120) NOT NULL,
      "emoji" varchar(16) NOT NULL DEFAULT '💬',
      "order" integer NOT NULL DEFAULT 0,
      "active" boolean NOT NULL DEFAULT true,
      "createdByUserId" integer REFERENCES "users"("id") ON DELETE SET NULL,
      "createdAt" timestamp NOT NULL DEFAULT NOW(),
      "updatedAt" timestamp NOT NULL DEFAULT NOW()
    );
  `);
  // Isolamento por admin: dois admins do mesmo tenant podem ter presets com
  // a mesma chave sem colidir entre si. O índice antigo era apenas por tenant.
  await db.execute(sql`DROP INDEX IF EXISTS uniq_feedback_preset_tenant_segment_key_expr;`);
  await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS uniq_feedback_preset_global_segment_key ON feedback_presets(segment, key) WHERE "tenantId" IS NULL;`);
  await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS uniq_feedback_preset_admin_segment_key ON feedback_presets("tenantId", "createdByUserId", segment, key) WHERE "tenantId" IS NOT NULL AND "createdByUserId" IS NOT NULL;`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_feedback_preset_segment ON feedback_presets(segment, active, "order");`);

  // Garante valor do enum role para bancos antigos
  await db.execute(sql`
    DO $$
    BEGIN
      ALTER TYPE role ADD VALUE IF NOT EXISTS 'reseller';
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END
    $$;
  `);

  // Tabela de revendas para bancos antigos
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "resellers" (
      "id" SERIAL PRIMARY KEY,
      "name" varchar(255) NOT NULL,
      "slug" varchar(120) NOT NULL UNIQUE,
      "userId" integer NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
      "createdAt" timestamp DEFAULT NOW() NOT NULL,
      "updatedAt" timestamp DEFAULT NOW() NOT NULL
    );
  `);



  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "rate_limits" (
      "key" text PRIMARY KEY,
      "count" integer NOT NULL DEFAULT 0,
      "resetAt" timestamp NOT NULL,
      "updatedAt" timestamp NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_rate_limits_resetAt ON rate_limits("resetAt");`
  );

  // Índices auxiliares
  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_tenants_resellerId ON tenants("resellerId");`
  );
  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_resellers_userId ON resellers("userId");`
  );
  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_resellers_slug ON resellers("slug");`
  );


  // Segurança de administradores e dispositivos confiáveis
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "admin_security" (
      "userId" integer PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
      "authorizationKeyHash" text NOT NULL,
      "keyCreatedAt" timestamp NOT NULL DEFAULT NOW(),
      "failedAttempts" integer NOT NULL DEFAULT 0,
      "lockedUntil" timestamp,
      "updatedAt" timestamp NOT NULL DEFAULT NOW()
    );
  `);
  await db.execute(sql`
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
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_trusted_devices_user ON trusted_devices("userId");`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "security_events" (
      "id" SERIAL PRIMARY KEY,
      "userId" integer REFERENCES "users"("id") ON DELETE SET NULL,
      "eventType" varchar(80) NOT NULL,
      "ipAddress" varchar(64),
      "userAgent" text,
      "metadata" json DEFAULT '{}'::json,
      "createdAt" timestamp NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "brandLogoFileKey" varchar(500);`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "admin_marketing_segments" (
      "id" SERIAL PRIMARY KEY,
      "userId" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "segment" varchar(80) NOT NULL,
      "createdAt" timestamp NOT NULL DEFAULT NOW(),
      UNIQUE("userId", "segment")
    );
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "marketing_templates" (
      "id" SERIAL PRIMARY KEY,
      "tenantId" integer REFERENCES "tenants"("id") ON DELETE CASCADE,
      "createdByUserId" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "scope" varchar(20) NOT NULL,
      "segment" varchar(80) NOT NULL DEFAULT 'generic',
      "category" varchar(80),
      "title" varchar(180) NOT NULL,
      "body" text NOT NULL,
      "active" boolean NOT NULL DEFAULT true,
      "createdAt" timestamp NOT NULL DEFAULT NOW(),
      "updatedAt" timestamp NOT NULL DEFAULT NOW()
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_marketing_templates_tenant ON marketing_templates("tenantId", "scope");`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_marketing_templates_segment ON marketing_templates("segment", "active");`);

  // Assinaturas, pagamentos e carteira de créditos extras
  await db.execute(sql`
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
  `);
  await db.execute(sql`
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
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_payments_tenant ON payments("tenantId", "createdAt");`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "credit_wallets" (
      "tenantId" integer PRIMARY KEY REFERENCES "tenants"("id") ON DELETE CASCADE,
      "balance" integer NOT NULL DEFAULT 0,
      "updatedAt" timestamp NOT NULL DEFAULT NOW()
    );
  `);
  await db.execute(sql`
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
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_credit_transactions_tenant ON credit_transactions("tenantId", "createdAt");`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "payment_webhook_events" (
      "id" SERIAL PRIMARY KEY,
      "provider" varchar(32) NOT NULL,
      "eventId" varchar(180) NOT NULL UNIQUE,
      "eventType" varchar(80),
      "payload" json DEFAULT '{}'::json,
      "processedAt" timestamp NOT NULL DEFAULT NOW()
    );
  `);

  // Indique e Ganhe: convites seguros e vinculados ao tenant/admin de origem.
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "referral_invites" (
      id SERIAL PRIMARY KEY,
      "tenantId" integer NOT NULL REFERENCES "tenants"(id) ON DELETE CASCADE,
      "adminId" integer NOT NULL REFERENCES "users"(id) ON DELETE CASCADE,
      "inviterUserId" integer NOT NULL REFERENCES "users"(id) ON DELETE CASCADE,
      "invitedUserId" integer REFERENCES "users"(id) ON DELETE SET NULL,
      "tokenHash" varchar(64) NOT NULL UNIQUE,
      "recipientName" varchar(255),
      "recipientEmail" varchar(320),
      "recipientPhone" varchar(64),
      status varchar(24) NOT NULL DEFAULT 'pending',
      "openedAt" timestamp,
      "acceptedAt" timestamp,
      "expiresAt" timestamp NOT NULL,
      "revokedAt" timestamp,
      "createdAt" timestamp NOT NULL DEFAULT NOW(),
      "updatedAt" timestamp NOT NULL DEFAULT NOW()
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_referral_tenant_admin ON referral_invites("tenantId", "adminId");`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_referral_inviter ON referral_invites("inviterUserId");`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_referral_status ON referral_invites(status, "expiresAt");`);

}