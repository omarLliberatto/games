// [Contenido para games-ms/src/games/games.controller.ts]

import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
  Logger,
  Param,
  Delete,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  ValidationPipe,
} from '@nestjs/common';
import { ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';

import { GamesService } from './games.service';
import { getClientDeviceType } from '@common/utils/client-device-type';

import { GameListDto } from './dtos/game.response';
import { LaunchGameDto, LaunchGameResponseDto } from './dtos/launch-game.dto';
import { PaginatedGamesDto } from './dtos/paginated-games.dto';
import { createPaginatedResponseDto } from '@common/types/pagination.types';
import { GetCategoriesListDto } from './dtos/get-categories-list.dto';
import { CategoriesListResponse } from './dtos/categories-list.response';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import { CreatePlayerGameRestrictionDto } from './dtos/create-player-game-restriction.dto';
import { CreatePlayerProducerRestrictionDto } from './dtos/create-player-producer-restriction.dto';

const PaginatedGamesResponse = createPaginatedResponseDto(GameListDto);

@Controller('games')
@ApiTags('Games')
@UseGuards(ApiKeyGuard)
@ApiSecurity('x-api-key')
export class GamesController {
  private readonly logger = new Logger(GamesController.name);

  constructor(private gamesService: GamesService) {}

  @Get('internal/search')
  @ApiResponse({ status: 200 })
  internalSearch(@Query('term') term: string) {
    this.logger.log(`[Internal Search] Buscando juegos con término: ${term}`);
    return this.gamesService.searchInternal(term);
  }

  // --- AÑADIDO: Endpoint para buscar productores ---
  @Get('internal/producers')
  @ApiResponse({ status: 200 })
  internalGetProducers() {
    this.logger.log(`[Internal Search] Buscando lista de productores`);
    return this.gamesService.getProducers();
  }
  // --- FIN AÑADIDO ---

  @Get()
  @ApiResponse({ status: 200, type: PaginatedGamesResponse })
  findAll(@Query() params: PaginatedGamesDto) {
    return this.gamesService.findAll(params);
  }

  @Get('categories')
  @ApiResponse({ status: 200, type: [CategoriesListResponse] })
  getCategories(@Query() params: GetCategoriesListDto) {
    return this.gamesService.getCategories(params);
  }

  @Post('launch')
  @UseGuards(ApiKeyGuard)
  @ApiResponse({ status: 200, type: LaunchGameResponseDto })
  launchGame(@Body() body: LaunchGameDto, @Req() request: Request) {
    const IP = request.ip;
    const clientType = getClientDeviceType(request);

    return this.gamesService.getRealLauncher({
      clientType,
      playerIp: IP,
      gameId: body.gameId,
      playerId: (request as any).user?.id || '',
    });
  }

  // --- AÑADIDO: Endpoints CRUD para Restricciones de Jugador (Internos) ---

  @Get('internal/players/:playerId/restrictions/games')
  getPlayerGameRestrictions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId', new ParseUUIDPipe()) tenantId: string,
  ) {
    return this.gamesService.getPlayerGameRestrictions(playerId, tenantId);
  }

  @Post('internal/players/restrictions/games')
  @HttpCode(HttpStatus.CREATED)
  addPlayerGameRestriction(
    @Body(new ValidationPipe()) dto: CreatePlayerGameRestrictionDto,
  ) {
    this.logger.log(
      `[addPlayerGameRestriction] Recibido DTO: ${JSON.stringify(dto)}`,
    );
    return this.gamesService.addPlayerGameRestriction(dto);
  }

  @Delete('internal/players/restrictions/games/:restrictionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removePlayerGameRestriction(
    @Param('restrictionId', new ParseUUIDPipe()) restrictionId: string,
  ) {
    return this.gamesService.removePlayerGameRestriction(restrictionId);
  }

  @Get('internal/players/:playerId/restrictions/producers')
  getPlayerProducerRestrictions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId', new ParseUUIDPipe()) tenantId: string,
  ) {
    return this.gamesService.getPlayerProducerRestrictions(playerId, tenantId);
  }

  @Post('internal/players/restrictions/producers')
  @HttpCode(HttpStatus.CREATED)
  addPlayerProducerRestriction(
    @Body(new ValidationPipe()) dto: CreatePlayerProducerRestrictionDto,
  ) {
    return this.gamesService.addPlayerProducerRestriction(dto);
  }

  @Delete('internal/players/restrictions/producers/:restrictionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removePlayerProducerRestriction(
    @Param('restrictionId', new ParseUUIDPipe()) restrictionId: string,
  ) {
    return this.gamesService.removePlayerProducerRestriction(restrictionId);
  }
}