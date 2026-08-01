ALTER TABLE IF EXISTS notifications
  ADD COLUMN IF NOT EXISTS "feedbackSegment" varchar(80) NOT NULL DEFAULT 'generic',
  ADD COLUMN IF NOT EXISTS "feedbackOptions" json DEFAULT '[]'::json;

ALTER TABLE IF EXISTS deliveries
  ALTER COLUMN "feedback" TYPE text USING "feedback"::text;

CREATE TABLE IF NOT EXISTS feedback_presets (
  id SERIAL PRIMARY KEY,
  "tenantId" integer REFERENCES tenants(id) ON DELETE CASCADE,
  segment varchar(80) NOT NULL DEFAULT 'generic',
  key varchar(80) NOT NULL,
  label varchar(120) NOT NULL,
  emoji varchar(16) NOT NULL DEFAULT '💬',
  "order" integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  "createdByUserId" integer REFERENCES users(id) ON DELETE SET NULL,
  "createdAt" timestamp NOT NULL DEFAULT NOW(),
  "updatedAt" timestamp NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_feedback_preset_tenant_segment_key
  ON feedback_presets(COALESCE("tenantId", 0), segment, key);
CREATE INDEX IF NOT EXISTS idx_feedback_preset_segment
  ON feedback_presets(segment, active, "order");

ALTER TABLE IF EXISTS schedules
  ADD COLUMN IF NOT EXISTS "feedbackSegment" varchar(80) NOT NULL DEFAULT 'generic',
  ADD COLUMN IF NOT EXISTS "feedbackOptions" json DEFAULT '[]'::json;
