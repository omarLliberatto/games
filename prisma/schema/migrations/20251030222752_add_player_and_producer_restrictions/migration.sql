-- CreateTable
CREATE TABLE "player_game_restrictions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "player_id" TEXT NOT NULL,
    "game_id" UUID NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "reason" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_game_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_producer_restrictions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "player_id" TEXT NOT NULL,
    "producer_id" UUID NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "reason" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_producer_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "player_game_restrictions_tenant_id_idx" ON "player_game_restrictions"("tenant_id");

-- CreateIndex
CREATE INDEX "player_game_restrictions_player_id_idx" ON "player_game_restrictions"("player_id");

-- CreateIndex
CREATE UNIQUE INDEX "player_game_restrictions_player_id_game_id_key" ON "player_game_restrictions"("player_id", "game_id");

-- CreateIndex
CREATE INDEX "player_producer_restrictions_tenant_id_idx" ON "player_producer_restrictions"("tenant_id");

-- CreateIndex
CREATE INDEX "player_producer_restrictions_player_id_idx" ON "player_producer_restrictions"("player_id");

-- CreateIndex
CREATE UNIQUE INDEX "player_producer_restrictions_player_id_producer_id_key" ON "player_producer_restrictions"("player_id", "producer_id");

-- AddForeignKey
ALTER TABLE "player_game_restrictions" ADD CONSTRAINT "player_game_restrictions_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_producer_restrictions" ADD CONSTRAINT "player_producer_restrictions_producer_id_fkey" FOREIGN KEY ("producer_id") REFERENCES "producers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
