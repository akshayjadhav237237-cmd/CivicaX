-- Tables and indexes declared in schema.prisma but never created by earlier migrations
-- (SOS, road closures, missing persons, volunteers, medical, dispatch, etc.).
-- Written with IF NOT EXISTS so it is safe on databases that were synced with 'prisma db push'.

-- AlterTable
ALTER TABLE "camera_feeds" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "flood_zone_risks" ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "sos_signals" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "message" TEXT NOT NULL DEFAULT 'EMERGENCY — I need help',
    "status" TEXT NOT NULL DEFAULT 'active',
    "resolved_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "sos_signals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "road_closures" (
    "id" TEXT NOT NULL,
    "road_name" TEXT NOT NULL,
    "blockage_type" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "photo_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "road_closures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "missing_persons" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "gender" TEXT NOT NULL,
    "last_known_lat" DOUBLE PRECISION NOT NULL,
    "last_known_lng" DOUBLE PRECISION NOT NULL,
    "description" TEXT NOT NULL,
    "photo_url" TEXT,
    "reporter_contact" TEXT NOT NULL,
    "reporter_relationship" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "missing_persons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "river_gauge_readings" (
    "id" TEXT NOT NULL,
    "discharge" DOUBLE PRECISION NOT NULL,
    "trend24h" DOUBLE PRECISION,
    "dangerStatus" TEXT NOT NULL,
    "forecast" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "river_gauge_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "hospital_capacities" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "distance_km" DOUBLE PRECISION NOT NULL,
    "total_beds" INTEGER NOT NULL,
    "available_beds" INTEGER NOT NULL,
    "icu_beds" INTEGER NOT NULL,
    "ambulances_total" INTEGER NOT NULL,
    "ambulances_deployed" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hospital_capacities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "blood_bank_statuses" (
    "id" TEXT NOT NULL,
    "hospital_id" TEXT NOT NULL,
    "a_positive" INTEGER NOT NULL DEFAULT 0,
    "b_positive" INTEGER NOT NULL DEFAULT 0,
    "o_positive" INTEGER NOT NULL DEFAULT 0,
    "ab_positive" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blood_bank_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "dispatch_suggestions" (
    "id" TEXT NOT NULL,
    "zone_id" TEXT NOT NULL,
    "suggested_resources" JSONB NOT NULL,
    "risk_score" DOUBLE PRECISION NOT NULL,
    "auto_generated" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispatch_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "sms_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "phone_number" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sms_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "notification_deliveries" (
    "id" TEXT NOT NULL,
    "alert_id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "disaster_event_reports" (
    "id" TEXT NOT NULL,
    "peak_rainfall" DOUBLE PRECISION NOT NULL,
    "peak_soil_saturation" DOUBLE PRECISION NOT NULL,
    "max_risk_score" DOUBLE PRECISION NOT NULL,
    "duration_hours" DOUBLE PRECISION NOT NULL,
    "streets_flagged" INTEGER NOT NULL,
    "population_affected" INTEGER NOT NULL,
    "sos_signals" INTEGER NOT NULL,
    "dispatches_count" INTEGER NOT NULL,
    "sms_sent" INTEGER NOT NULL,
    "summary" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disaster_event_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "mutual_aid_requests" (
    "id" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "urgency" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mutual_aid_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "volunteers" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "skills" TEXT[],
    "languages" TEXT[],
    "availability" TEXT NOT NULL,
    "vehicle" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "volunteers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "drone_feeds" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rtsp_url" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'awaiting_feed',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "drone_feeds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sos_signals_status_idx" ON "sos_signals"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sos_signals_created_at_idx" ON "sos_signals"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "blood_bank_statuses_hospital_id_key" ON "blood_bank_statuses"("hospital_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "civic_reports_status_idx" ON "civic_reports"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "civic_reports_user_id_idx" ON "civic_reports"("user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "civic_reports_created_at_idx" ON "civic_reports"("created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "civic_reports_category_idx" ON "civic_reports"("category");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "emergency_alerts_is_active_idx" ON "emergency_alerts"("is_active");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "emergency_alerts_zone_id_idx" ON "emergency_alerts"("zone_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "emergency_alerts_level_idx" ON "emergency_alerts"("level");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "emergency_alerts_created_at_idx" ON "emergency_alerts"("created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "flood_snapshots_created_at_idx" ON "flood_snapshots"("created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "flood_snapshots_zone_id_idx" ON "flood_snapshots"("zone_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "flood_zone_risks_updated_at_idx" ON "flood_zone_risks"("updated_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "safety_reports_urgency_idx" ON "safety_reports"("urgency");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "safety_reports_created_at_idx" ON "safety_reports"("created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "safety_reports_user_id_idx" ON "safety_reports"("user_id");

