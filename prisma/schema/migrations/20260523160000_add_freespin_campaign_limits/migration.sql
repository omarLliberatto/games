ALTER TABLE "freespin_campaigns"
ADD COLUMN "max_prize_amount" DECIMAL(28,12),
ADD COLUMN "max_claims" INTEGER,
ADD COLUMN "max_claims_per_player" INTEGER;
