import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';

import { GamesService } from './games.service';
import { JwtGuard } from 'src/auth/guards/jwt-auth.guard';
import { getClientDeviceType } from '@common/utils/client-device-type';

import { GameListDto } from './dtos/game.dto';
import { LaunchGameDto, LaunchGameResponseDto } from './dtos/launch-game.dto';

@Controller()
@ApiTags('Games')
// @UseGuards(JwtGuard)
@ApiBearerAuth('access-token')
export class GamesController {
  constructor(private gamesService: GamesService) {}

  @Get('games')
  @ApiResponse({ status: 200, type: [GameListDto] })
  findAll() {
    return this.gamesService.findAll();
  }

  @Post('games/launch')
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
