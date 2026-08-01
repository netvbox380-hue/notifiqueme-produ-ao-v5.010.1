CREATE TABLE IF NOT EXISTS referral_invites (
  id SERIAL PRIMARY KEY,
  "tenantId" integer NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  "adminId" integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "inviterUserId" integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "invitedUserId" integer REFERENCES users(id) ON DELETE SET NULL,
  "tokenHash" varchar(64) NOT NULL UNIQUE,
  "recipientName" varchar(255), "recipientEmail" varchar(320), "recipientPhone" varchar(64),
  status varchar(24) NOT NULL DEFAULT 'pending',
  "openedAt" timestamp, "acceptedAt" timestamp, "expiresAt" timestamp NOT NULL, "revokedAt" timestamp,
  "createdAt" timestamp NOT NULL DEFAULT NOW(), "updatedAt" timestamp NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_referral_tenant_admin ON referral_invites ("tenantId", "adminId");
CREATE INDEX IF NOT EXISTS idx_referral_inviter ON referral_invites ("inviterUserId");
CREATE INDEX IF NOT EXISTS idx_referral_status ON referral_invites (status, "expiresAt");
