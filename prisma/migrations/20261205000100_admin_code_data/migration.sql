-- Owner, 5 Dec 2026: the platform admin sees every QR made — how account codes were made, and codes visitors make
-- and download on the public generator.
ALTER TABLE "QRCode" ADD COLUMN IF NOT EXISTS "createdVia" TEXT;

-- Codes made before this column: the source was written in their QR_CREATED security event.
UPDATE "QRCode" q SET "createdVia" = e."meta"->>'source'
FROM "SecurityEvent" e
WHERE q."createdVia" IS NULL AND e."type" = 'QR_CREATED' AND e."meta"->>'qrCodeId' = q."id";

CREATE TABLE "GeneratedQRCode" (
    "id" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "dataHash" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "qrType" TEXT,
    "name" TEXT,
    "design" JSONB,
    "formats" TEXT NOT NULL,
    "downloads" INTEGER NOT NULL DEFAULT 1,
    "sourcePath" TEXT,
    "referrer" TEXT,
    "country" TEXT,
    "region" TEXT,
    "city" TEXT,
    "deviceType" TEXT,
    "browser" TEXT,
    "os" TEXT,
    "language" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GeneratedQRCode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GeneratedQRCode_visitorId_dataHash_key" ON "GeneratedQRCode"("visitorId", "dataHash");
CREATE INDEX "GeneratedQRCode_lastAt_idx" ON "GeneratedQRCode"("lastAt");
CREATE INDEX "GeneratedQRCode_createdAt_idx" ON "GeneratedQRCode"("createdAt");
