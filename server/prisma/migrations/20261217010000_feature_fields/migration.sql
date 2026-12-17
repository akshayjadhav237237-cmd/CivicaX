-- Fields the portals need: civic report titles/codes/upvotes, relief-camp logistics,
-- missing-person reunification, SOS urgency, road-closure detours, volunteer status.

-- AlterTable
ALTER TABLE "civic_reports" ADD COLUMN IF NOT EXISTS "report_code" TEXT,
ADD COLUMN IF NOT EXISTS "title" TEXT,
ADD COLUMN IF NOT EXISTS "upvotes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "urgency" TEXT NOT NULL DEFAULT 'medium';

-- AlterTable
ALTER TABLE "missing_persons" ADD COLUMN IF NOT EXISTS "found_at" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "found_note" TEXT,
ADD COLUMN IF NOT EXISTS "reported_by_id" TEXT;

-- AlterTable
ALTER TABLE "road_closures" ADD COLUMN IF NOT EXISTS "alternative_route" TEXT,
ADD COLUMN IF NOT EXISTS "reason" TEXT,
ADD COLUMN IF NOT EXISTS "reported_by_id" TEXT;

-- AlterTable
ALTER TABLE "safe_zones" ADD COLUMN IF NOT EXISTS "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "blankets" INTEGER,
ADD COLUMN IF NOT EXISTS "contact" TEXT,
ADD COLUMN IF NOT EXISTS "food_days" INTEGER,
ADD COLUMN IF NOT EXISTS "medical_kits" INTEGER,
ADD COLUMN IF NOT EXISTS "occupancy" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "water_litres" INTEGER;

-- AlterTable
ALTER TABLE "safety_reports" ADD COLUMN IF NOT EXISTS "confirmed_by" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "sos_signals" ADD COLUMN IF NOT EXISTS "people" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS "urgency" TEXT NOT NULL DEFAULT 'high';

-- AlterTable
ALTER TABLE "volunteers" ADD COLUMN IF NOT EXISTS "phone" TEXT,
ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'available',
ADD COLUMN IF NOT EXISTS "user_id" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "civic_report_upvotes" (
    "report_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "civic_report_upvotes_pkey" PRIMARY KEY ("report_id","user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "civic_reports_report_code_key" ON "civic_reports"("report_code");

