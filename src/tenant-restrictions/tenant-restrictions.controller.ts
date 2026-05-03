import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { JwtGuard } from "src/auth/guards/jwt-auth.guard";
import { AddGameExclusionDto } from "./dto/add-game-exclusion.dto";
import { AddProducerExclusionDto } from "./dto/add-producer-exclusion.dto";
import { AddGameExclusionCommand } from "./commands/impl/add-game-exclusion.command";
import { AddProducerExclusionCommand } from "./commands/impl/add-producer-exclusion.command";
import { GetTenantGameExclusionsQuery } from "./queries/impl/get-tenant-game-exclusions.query";
import { GetTenantProducerExclusionsQuery } from "./queries/impl/get-tenant-producer-exclusions.query";
import { RemoveGameExclusionCommand } from "./commands/impl/remove-game-exclusion.command";
import { RemoveProducerExclusionCommand } from "./commands/impl/remove-producer-exclusion.command";
import { RequireAuthorizer } from "src/submodules/sm-play-common";

@UseGuards(JwtGuard)
@RequireAuthorizer("USERS")
@Controller("adm/games/tenant-restrictions")
export class TenantRestrictionsController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get("games")
  async getGameExclusions(@Query("tenantId", ParseUUIDPipe) tenantId: string) {
    return this.queryBus.execute(
      new GetTenantGameExclusionsQuery(tenantId),
    );
  }

  @Post("games")
  @HttpCode(HttpStatus.CREATED)
  async addGameExclusion(@Body(ValidationPipe) dto: AddGameExclusionDto) {
    return this.commandBus.execute(
      new AddGameExclusionCommand(dto.tenantId, dto.gameId, dto.reason),
    );
  }

  @Delete("games/:exclusionId")
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeGameExclusion(
    @Param("exclusionId", ParseUUIDPipe) exclusionId: string,
  ) {
    return this.commandBus.execute(
      new RemoveGameExclusionCommand(exclusionId),
    );
  }

  @Get("producers")
  async getProducerExclusions(
    @Query("tenantId", ParseUUIDPipe) tenantId: string,
  ) {
    return this.queryBus.execute(
      new GetTenantProducerExclusionsQuery(tenantId),
    );
  }

  @Post("producers")
  @HttpCode(HttpStatus.CREATED)
  async addProducerExclusion( @Body(ValidationPipe) dto: AddProducerExclusionDto,) {
    return this.commandBus.execute(
      new AddProducerExclusionCommand(
        dto.tenantId,
        dto.producerId,
        dto.reason,
      ),
    );
  }

  @Delete("producers/:exclusionId")
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeProducerExclusion(
    @Param("exclusionId", ParseUUIDPipe) exclusionId: string,
  ) {
    return this.commandBus.execute(
      new RemoveProducerExclusionCommand(exclusionId),
    );
  }
}
