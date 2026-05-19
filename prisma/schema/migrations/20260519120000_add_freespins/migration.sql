-- CreateEnum
CREATE TYPE "FreespinStatus" AS ENUM ('ISSUED', 'FINISHED', 'CANCELED', 'FAILED');

-- CreateTable
CREATE TABLE "freespins" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "player_id" TEXT NOT NULL,
    "spins" INTEGER NOT NULL,
    "bet_level" INTEGER NOT NULL,
    "valid_until" TIMESTAMP(3) NOT NULL,
    "payload" TEXT,
    "status" "FreespinStatus" NOT NULL DEFAULT 'ISSUED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "freespins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freespin_games" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "game_id" UUID NOT NULL,
    "freespin_id" UUID NOT NULL,

    CONSTRAINT "freespin_games_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "freespins_player_id_idx" ON "freespins"("player_id");

-- CreateIndex
CREATE INDEX "freespins_status_idx" ON "freespins"("status");

-- CreateIndex
CREATE INDEX "freespin_games_game_id_idx" ON "freespin_games"("game_id");

-- CreateIndex
CREATE INDEX "freespin_games_freespin_id_idx" ON "freespin_games"("freespin_id");

-- AddForeignKey
ALTER TABLE "freespin_games" ADD CONSTRAINT "freespin_games_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freespin_games" ADD CONSTRAINT "freespin_games_freespin_id_fkey" FOREIGN KEY ("freespin_id") REFERENCES "freespins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
