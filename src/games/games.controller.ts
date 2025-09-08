import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { GamesService } from './games.service';
import { ApiTags } from '@nestjs/swagger';
import { MockPlayersService } from '@common/mock/mock-players.service';
import { Request } from 'express';
import { UAParser } from 'ua-parser-js';

@Controller()
@ApiTags('Games')
export class GamesController {
  constructor(private gamesService: GamesService) {}

  @Get('games')
  findAll() {
    return this.gamesService.findAll();
  }

  @Post('games/launch')
  launchGame(@Body() body: { gameId: string }, @Req() request: Request) {
    const IP = request.ip;
    const userAgent = request.headers['user-agent'];
    const parser = new UAParser(userAgent);
    const result = parser.getResult();
    const clientType = result.device.type ? 'mobile' : 'desktop';

    return this.gamesService.getRealLauncher({
      clientType,
      playerIp: IP,
      gameId: body.gameId,
      playerId: (request as any).user?.id || '',
    });
  }
}
