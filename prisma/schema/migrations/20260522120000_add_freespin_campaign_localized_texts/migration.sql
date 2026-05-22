ALTER TABLE "freespin_campaigns"
  ADD COLUMN IF NOT EXISTS "display_names" JSONB,
  ADD COLUMN IF NOT EXISTS "descriptions" JSONB;
