ALTER TYPE "FreespinStatus" ADD VALUE IF NOT EXISTS 'PENDING_ACTIVATION';
ALTER TYPE "FreespinStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'FreespinAudienceType') THEN
    CREATE TYPE "FreespinAudienceType" AS ENUM ('PLAYER', 'SEGMENT', 'CATEGORY');
  END IF;
END $$;

ALTER TABLE "freespins"
  ADD COLUMN IF NOT EXISTS "tenant_id" UUID,
  ADD COLUMN IF NOT EXISTS "campaign_id" UUID,
  ADD COLUMN IF NOT EXISTS "activation_deadline" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "activated_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "issued_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "finished_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "failure_reason" TEXT;

ALTER TABLE "freespins" ALTER COLUMN "valid_until" DROP NOT NULL;

CREATE TABLE IF NOT EXISTS "freespin_campaigns" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "display_name" TEXT,
  "description" TEXT,
  "image_url" TEXT,
  "mobile_image_url" TEXT,
  "spins" INTEGER NOT NULL,
  "bet_level" INTEGER NOT NULL DEFAULT 1,
  "activation_days" INTEGER NOT NULL DEFAULT 7,
  "expiration_days" INTEGER NOT NULL DEFAULT 30,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "valid_from" TIMESTAMP(3) NOT NULL,
  "valid_to" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "freespin_campaigns_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "freespin_campaign_games" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "campaign_id" UUID NOT NULL,
  "game_id" UUID NOT NULL,
  CONSTRAINT "freespin_campaign_games_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "freespin_campaign_audiences" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "campaign_id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "type" "FreespinAudienceType" NOT NULL,
  "reference_id" TEXT,
  "reference_name" TEXT,
  "player_count" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "freespin_campaign_audiences_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "freespin_campaigns_tenant_id_name_key" ON "freespin_campaigns"("tenant_id", "name");
CREATE INDEX IF NOT EXISTS "freespin_campaigns_tenant_id_idx" ON "freespin_campaigns"("tenant_id");
CREATE INDEX IF NOT EXISTS "freespin_campaigns_is_active_idx" ON "freespin_campaigns"("is_active");
CREATE UNIQUE INDEX IF NOT EXISTS "freespin_campaign_games_campaign_id_game_id_key" ON "freespin_campaign_games"("campaign_id", "game_id");
CREATE INDEX IF NOT EXISTS "freespin_campaign_games_game_id_idx" ON "freespin_campaign_games"("game_id");
CREATE INDEX IF NOT EXISTS "freespin_campaign_audiences_campaign_id_idx" ON "freespin_campaign_audiences"("campaign_id");
CREATE INDEX IF NOT EXISTS "freespin_campaign_audiences_tenant_id_idx" ON "freespin_campaign_audiences"("tenant_id");
CREATE INDEX IF NOT EXISTS "freespins_tenant_id_idx" ON "freespins"("tenant_id");
CREATE INDEX IF NOT EXISTS "freespins_campaign_id_idx" ON "freespins"("campaign_id");
CREATE INDEX IF NOT EXISTS "freespins_activation_deadline_idx" ON "freespins"("activation_deadline");
CREATE UNIQUE INDEX IF NOT EXISTS "freespins_campaign_id_player_id_key" ON "freespins"("campaign_id", "player_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'freespin_campaign_games_campaign_id_fkey'
  ) THEN
    ALTER TABLE "freespin_campaign_games"
      ADD CONSTRAINT "freespin_campaign_games_campaign_id_fkey"
      FOREIGN KEY ("campaign_id") REFERENCES "freespin_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'freespin_campaign_games_game_id_fkey'
  ) THEN
    ALTER TABLE "freespin_campaign_games"
      ADD CONSTRAINT "freespin_campaign_games_game_id_fkey"
      FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'freespin_campaign_audiences_campaign_id_fkey'
  ) THEN
    ALTER TABLE "freespin_campaign_audiences"
      ADD CONSTRAINT "freespin_campaign_audiences_campaign_id_fkey"
      FOREIGN KEY ("campaign_id") REFERENCES "freespin_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'freespins_campaign_id_fkey'
  ) THEN
    ALTER TABLE "freespins"
      ADD CONSTRAINT "freespins_campaign_id_fkey"
      FOREIGN KEY ("campaign_id") REFERENCES "freespin_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
