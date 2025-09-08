import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { SoftswissService } from './services/softswiss.service';
import { Request } from 'express';
import { ApiProperty } from '@nestjs/swagger';
import { UAParser } from 'ua-parser-js';

export class CallbackData {
  @ApiProperty()
  data: any;
}
export class CallbackQuery {
  @ApiProperty()
  data: string;
}

@Controller('softswiss')
export class SoftswissController {
  constructor(private readonly softswissService: SoftswissService) {}

  @Get('player')
  async getPlayer() {
    return this.softswissService.getPlayer();
  }

  @Get('games')
  async games() {
    return this.softswissService.getGamesList();
  }

  @Get('games/demo/:id')
  getDemoLauncher(@Param('id') id: string, @Req() request: Request) {
    const IP = request.ip;
    const userAgent = request.headers['user-agent'];
    const parser = new UAParser(userAgent);
    const result = parser.getResult();
    const clientType = result.device.type ? 'mobile' : 'desktop';

    return this.softswissService.getDemoLauncher(id, IP, clientType);
  }

  @Get('games/real/:gameId/:playerId')
  getRealLauncher(
    @Param('gameId') gameId: string,
    @Param('playerId') playerId: string,
    @Req() request: Request,
  ) {
    const IP = request.ip;
    const userAgent = request.headers['user-agent'];
    const parser = new UAParser(userAgent);
    const result = parser.getResult();
    const clientType = result.device.type ? 'mobile' : 'desktop';

    return this.softswissService.getRealLauncher({
      gameId,
      playerId,
      playerIp: IP,
      clientType,
    });
  }

  @Get('providers')
  async getProviders() {
    return this.softswissService.getProviders();
  }

  @Get('logs')
  getLogs(
    @Query('page') page?: number,
    @Query('count') count?: number,
    @Query('path') path?: string,
  ) {
    return this.softswissService.getLogs({
      page: Number(page),
      count: Number(count),
      path,
    });
  }
}
