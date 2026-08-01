ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "brandLogoFileKey" varchar(500);

CREATE TABLE IF NOT EXISTS "admin_marketing_segments" (
  "id" SERIAL PRIMARY KEY,
  "userId" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "segment" varchar(80) NOT NULL,
  "createdAt" timestamp NOT NULL DEFAULT NOW(),
  UNIQUE("userId", "segment")
);

CREATE TABLE IF NOT EXISTS "marketing_templates" (
  "id" SERIAL PRIMARY KEY,
  "tenantId" integer REFERENCES "tenants"("id") ON DELETE CASCADE,
  "createdByUserId" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "scope" varchar(20) NOT NULL CHECK ("scope" IN ('global','company','personal')),
  "segment" varchar(80) NOT NULL DEFAULT 'generic',
  "category" varchar(80),
  "title" varchar(180) NOT NULL,
  "body" text NOT NULL,
  "active" boolean NOT NULL DEFAULT true,
  "createdAt" timestamp NOT NULL DEFAULT NOW(),
  "updatedAt" timestamp NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_marketing_templates_tenant ON marketing_templates("tenantId", "scope");
CREATE INDEX IF NOT EXISTS idx_marketing_templates_segment ON marketing_templates("segment", "active");
