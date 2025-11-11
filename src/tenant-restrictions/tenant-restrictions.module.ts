import { Module } from "@nestjs/common";
import { CqrsModule } from "@nestjs/cqrs";
import { PrismaModule } from "src/prisma/prisma.module";
import { TenantRestrictionsController } from "./tenant-restrictions.controller";

import { AddGameExclusionHandler } from "./commands/handlers/add-game-exclusion.handler";
import { AddProducerExclusionHandler } from "./commands/handlers/add-producer-exclusion.handler";
import { RemoveGameExclusionHandler } from "./commands/handlers/remove-game-exclusion.handler";
import { RemoveProducerExclusionHandler } from "./commands/handlers/remove-producer-exclusion.handler";

import { GetTenantGameExclusionsHandler } from "./queries/handlers/get-tenant-game-exclusions.handler";
import { GetTenantProducerExclusionsHandler } from "./queries/handlers/get-tenant-producer-exclusions.handler";

export const CommandHandlers = [
  AddGameExclusionHandler,
  AddProducerExclusionHandler,
  RemoveGameExclusionHandler,
  RemoveProducerExclusionHandler,
];

export const QueryHandlers = [
  GetTenantGameExclusionsHandler,
  GetTenantProducerExclusionsHandler,
];

@Module({
  imports: [CqrsModule, PrismaModule],
  controllers: [TenantRestrictionsController],
  providers: [...CommandHandlers, ...QueryHandlers],
})
export class TenantRestrictionsModule {}