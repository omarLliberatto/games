-- CreateEnum
CREATE TYPE "ClientType" AS ENUM ('desktop', 'mobile');

-- CreateEnum
CREATE TYPE "SessionTransactionType" AS ENUM ('BET', 'WIN');

-- CreateEnum
CREATE TYPE "TransactionStatus" AS ENUM ('OK', 'ROLLED_BACK', 'TOMBSTONED');

-- CreateEnum
CREATE TYPE "PromoTransactionType" AS ENUM ('BET', 'WIN', 'PRIZE', 'ROLLBACK');

-- CreateEnum
CREATE TYPE "GameCategory" AS ENUM ('slots', 'roulette', 'card', 'casual', 'lottery', 'poker', 'craps', 'video_poker', 'crash', 'fishing', 'mines', 'scratch', 'virtual_sports', 'game_show');

-- CreateEnum
CREATE TYPE "LogLevel" AS ENUM ('ERROR', 'FATAL');

-- CreateEnum
CREATE TYPE "HttpMethod" AS ENUM ('GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD');

-- CreateTable
CREATE TABLE "logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "error_level" "LogLevel" NOT NULL DEFAULT 'ERROR',
    "error_message" TEXT,
    "stack_trace" TEXT,
    "endpoint" TEXT,
    "path" TEXT NOT NULL,
    "http_method" "HttpMethod" NOT NULL,
    "status_code" INTEGER NOT NULL,
    "request_data" JSONB,
    "user_id" TEXT,
    "metadata" JSONB,

    CONSTRAINT "logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "providers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "producers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "thumbnails" JSONB NOT NULL,

    CONSTRAINT "producers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_exclusions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "gameId" UUID NOT NULL,
    "tenantId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "game_exclusions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "games" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "external_id" TEXT NOT NULL,
    "code_name" TEXT NOT NULL,
    "producer_name" TEXT NOT NULL,
    "provider_id" UUID NOT NULL,
    "producer_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "category" "GameCategory" NOT NULL,
    "theme" TEXT NOT NULL,
    "devices" TEXT[],
    "live" BOOLEAN NOT NULL,
    "released_at" TIMESTAMP(3),
    "payout" DECIMAL(9,5),
    "volatility_rating" TEXT,
    "hit_rate" TEXT,
    "has_freespins" BOOLEAN NOT NULL,
    "has_jackpot" BOOLEAN NOT NULL,
    "lines" INTEGER,
    "ways" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "recalled_at" TIMESTAMP(3),
    "thumbnails" JSONB NOT NULL,

    CONSTRAINT "games_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_restrictions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "game_id" UUID,
    "provider_id" UUID,
    "player_id" UUID,
    "player_category_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "game_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promo_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "provider_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "rollback_id" TEXT,
    "type" "PromoTransactionType" NOT NULL,
    "status" "TransactionStatus" NOT NULL,
    "currency" TEXT,
    "amount" DECIMAL(65,30),
    "prize_details" TEXT,
    "event_id" TEXT,
    "eventType" TEXT NOT NULL,
    "balance_before" DECIMAL(18,12),
    "balance_after" DECIMAL(18,12),
    "processed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "details" JSONB,

    CONSTRAINT "promo_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "softswiss_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "url" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "request_body" JSONB NOT NULL,
    "query_params" JSONB NOT NULL,
    "request_headers" JSONB NOT NULL,

    CONSTRAINT "softswiss_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_game_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "player_ip" TEXT NOT NULL,
    "client_type" "ClientType" NOT NULL,
    "game_id" UUID NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_game_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_session_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "round_id" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "bet_amount" DECIMAL(18,12) NOT NULL DEFAULT 0,
    "win_amount" DECIMAL(18,12) NOT NULL DEFAULT 0,
    "balance_before" DECIMAL(18,12) NOT NULL,
    "balance_after" DECIMAL(18,12) NOT NULL,
    "type" "SessionTransactionType" NOT NULL,
    "status" "TransactionStatus" NOT NULL DEFAULT 'OK',
    "round_finished" BOOLEAN NOT NULL,
    "rollback_id" TEXT,
    "session_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "game_session_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "logs_date_idx" ON "logs"("date");

-- CreateIndex
CREATE INDEX "logs_error_level_idx" ON "logs"("error_level");

-- CreateIndex
CREATE INDEX "logs_endpoint_idx" ON "logs"("endpoint");

-- CreateIndex
CREATE UNIQUE INDEX "providers_name_key" ON "providers"("name");

-- CreateIndex
CREATE UNIQUE INDEX "providers_code_key" ON "providers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "producers_name_key" ON "producers"("name");

-- CreateIndex
CREATE UNIQUE INDEX "game_exclusions_gameId_tenantId_key" ON "game_exclusions"("gameId", "tenantId");

-- CreateIndex
CREATE INDEX "games_provider_id_idx" ON "games"("provider_id");

-- CreateIndex
CREATE INDEX "games_producer_id_idx" ON "games"("producer_id");

-- CreateIndex
CREATE INDEX "games_category_idx" ON "games"("category");

-- CreateIndex
CREATE INDEX "games_active_idx" ON "games"("active");

-- CreateIndex
CREATE UNIQUE INDEX "games_provider_id_external_id_key" ON "games"("provider_id", "external_id");

-- CreateIndex
CREATE INDEX "game_restrictions_tenant_id_idx" ON "game_restrictions"("tenant_id");

-- CreateIndex
CREATE INDEX "game_restrictions_game_id_idx" ON "game_restrictions"("game_id");

-- CreateIndex
CREATE INDEX "game_restrictions_provider_id_idx" ON "game_restrictions"("provider_id");

-- CreateIndex
CREATE INDEX "game_restrictions_player_id_idx" ON "game_restrictions"("player_id");

-- CreateIndex
CREATE INDEX "game_restrictions_player_category_id_idx" ON "game_restrictions"("player_category_id");

-- CreateIndex
CREATE INDEX "game_restrictions_is_active_idx" ON "game_restrictions"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "promo_transactions_external_id_key" ON "promo_transactions"("external_id");

-- CreateIndex
CREATE INDEX "promo_transactions_tenant_id_idx" ON "promo_transactions"("tenant_id");

-- CreateIndex
CREATE INDEX "promo_transactions_player_id_idx" ON "promo_transactions"("player_id");

-- CreateIndex
CREATE INDEX "promo_transactions_type_idx" ON "promo_transactions"("type");

-- CreateIndex
CREATE INDEX "promo_transactions_external_id_idx" ON "promo_transactions"("external_id");

-- CreateIndex
CREATE UNIQUE INDEX "game_session_transactions_external_id_key" ON "game_session_transactions"("external_id");

-- CreateIndex
CREATE INDEX "game_session_transactions_session_id_created_at_idx" ON "game_session_transactions"("session_id", "created_at");

-- AddForeignKey
ALTER TABLE "game_exclusions" ADD CONSTRAINT "game_exclusions_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "games"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "games" ADD CONSTRAINT "games_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "games" ADD CONSTRAINT "games_producer_id_fkey" FOREIGN KEY ("producer_id") REFERENCES "producers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_restrictions" ADD CONSTRAINT "game_restrictions_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_restrictions" ADD CONSTRAINT "game_restrictions_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promo_transactions" ADD CONSTRAINT "promo_transactions_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_game_sessions" ADD CONSTRAINT "player_game_sessions_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_session_transactions" ADD CONSTRAINT "game_session_transactions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "player_game_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
