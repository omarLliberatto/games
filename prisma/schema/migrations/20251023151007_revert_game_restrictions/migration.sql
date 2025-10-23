/*
  Warnings:

  - You are about to drop the `game_restrictions` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "public"."game_restrictions" DROP CONSTRAINT "game_restrictions_game_id_fkey";

-- DropForeignKey
ALTER TABLE "public"."game_restrictions" DROP CONSTRAINT "game_restrictions_provider_id_fkey";

-- DropTable
DROP TABLE "public"."game_restrictions";
