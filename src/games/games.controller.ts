import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { GamesService } from './games.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { UAParser } from 'ua-parser-js';
import { JwtGuard } from 'src/auth/guards/jwt-auth.guard';

@Controller()
@ApiTags('Games')
@UseGuards(JwtGuard)
@ApiBearerAuth('access-token')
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
