-- Owner, 5 Dec 2026: printed codes are never handed to someone else; account deletion is scheduled; destinations are
-- screened against public threat feeds.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deletionRequestedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deletionDueAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deletionRemindedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "RetiredCode" (
    "code" TEXT NOT NULL,
    "workspaceId" TEXT,
    "qrCodeId" TEXT,
    "reason" TEXT NOT NULL,
    "retiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RetiredCode_pkey" PRIMARY KEY ("code")
);
CREATE INDEX IF NOT EXISTS "RetiredCode_workspaceId_idx" ON "RetiredCode"("workspaceId");

CREATE TABLE IF NOT EXISTS "ThreatEntry" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ThreatEntry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ThreatEntry_kind_value_key" ON "ThreatEntry"("kind", "value");
CREATE INDEX IF NOT EXISTS "ThreatEntry_lastSeen_idx" ON "ThreatEntry"("lastSeen");

-- Retire a code's short code and platform link whenever the row goes (a single delete, a workspace or account
-- cascade, anything) or its link changes. Values are lowercased: one namespace, case-insensitive.
CREATE OR REPLACE FUNCTION qra_retire_code() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."shortCode" IS NOT NULL THEN
      INSERT INTO "RetiredCode" ("code", "workspaceId", "qrCodeId", "reason")
      VALUES (lower(OLD."shortCode"), OLD."workspaceId", OLD."id", 'deleted') ON CONFLICT ("code") DO NOTHING;
    END IF;
    IF OLD."slug" IS NOT NULL AND OLD."customDomainId" IS NULL THEN
      INSERT INTO "RetiredCode" ("code", "workspaceId", "qrCodeId", "reason")
      VALUES (lower(OLD."slug"), OLD."workspaceId", OLD."id", 'deleted') ON CONFLICT ("code") DO NOTHING;
    END IF;
    RETURN OLD;
  END IF;
  -- UPDATE: a link that changed may already be printed
  IF OLD."slug" IS NOT NULL AND OLD."customDomainId" IS NULL
     AND (NEW."slug" IS DISTINCT FROM OLD."slug" OR NEW."customDomainId" IS NOT NULL) THEN
    INSERT INTO "RetiredCode" ("code", "workspaceId", "qrCodeId", "reason")
    VALUES (lower(OLD."slug"), OLD."workspaceId", OLD."id", 'renamed') ON CONFLICT ("code") DO NOTHING;
  END IF;
  IF OLD."shortCode" IS NOT NULL AND NEW."shortCode" IS DISTINCT FROM OLD."shortCode" THEN
    INSERT INTO "RetiredCode" ("code", "workspaceId", "qrCodeId", "reason")
    VALUES (lower(OLD."shortCode"), OLD."workspaceId", OLD."id", 'renamed') ON CONFLICT ("code") DO NOTHING;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS qra_retire_code_delete ON "QRCode";
CREATE TRIGGER qra_retire_code_delete BEFORE DELETE ON "QRCode" FOR EACH ROW EXECUTE FUNCTION qra_retire_code();
DROP TRIGGER IF EXISTS qra_retire_code_update ON "QRCode";
CREATE TRIGGER qra_retire_code_update AFTER UPDATE OF "slug", "shortCode", "customDomainId" ON "QRCode"
  FOR EACH ROW EXECUTE FUNCTION qra_retire_code();

-- One case-insensitive namespace for short codes and platform links: fast lookups for the "is it taken" check.
CREATE INDEX IF NOT EXISTS "QRCode_lower_shortCode_idx" ON "QRCode" (lower("shortCode"));
CREATE INDEX IF NOT EXISTS "QRCode_lower_slug_platform_idx" ON "QRCode" (lower("slug")) WHERE "customDomainId" IS NULL;
