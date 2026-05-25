CREATE TYPE "FreespinPayoutWalletType" AS ENUM ('REAL', 'BONUS');

ALTER TABLE "freespins"
  ADD COLUMN "payout_wallet_type" "FreespinPayoutWalletType";
