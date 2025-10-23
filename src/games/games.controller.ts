// [Contenido para games-ms/src/games/games.controller.ts]

import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
  Logger, // <-- AÑADIDO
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

const PaginatedGamesResponse = createPaginatedResponseDto(GameListDto);

@Controller('games')
@ApiTags('Games')
@UseGuards(ApiKeyGuard)
@ApiSecurity('x-api-key')
export class GamesController {
  private readonly logger = new Logger(GamesController.name); // <-- AÑADIDO

  constructor(private gamesService: GamesService) {}

  // --- ENDPOINT INTERNO AÑADIDO ---
  @Get('internal/search')
  @ApiResponse({ status: 200 })
  internalSearch(@Query('term') term: string) {
    this.logger.log(`[Internal Search] Buscando juegos con término: ${term}`); // <-- AÑADIDO
    return this.gamesService.searchInternal(term);
  }
  // ---------------------------------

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
}