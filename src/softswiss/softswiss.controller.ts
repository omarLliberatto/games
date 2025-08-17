import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { SoftswissService } from './services/softswiss.service';
import { Request } from 'express';
import { ApiProperty } from '@nestjs/swagger';
import { IsPublicApi } from 'src/auth/decorators/public-api.decorator';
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

  @Get('games')
  @IsPublicApi()
  async games() {
    return this.softswissService.getGamesList();
  }

  @Get('games/demo/:id')
  @IsPublicApi()
  getDemoLauncher(@Param('id') id: string, @Req() request: Request) {
    const IP = request.ip;
    const userAgent = request.headers['user-agent'];
    const parser = new UAParser(userAgent);
    const result = parser.getResult();
    const clientType = result.device.type ? 'mobile' : 'desktop';

    console.log('GAME DEMO LAUNCHER', {
      IP,
      clientType,
    });

    return this.softswissService.getDemoLauncher(id, IP, clientType);
  }

  @Get('games/real/:id')
  @IsPublicApi()
  getRealLauncher(@Param('id') id: string, @Req() request: Request) {
    const IP = request.ip;
    const userAgent = request.headers['user-agent'];
    const parser = new UAParser(userAgent);
    const result = parser.getResult();
    const clientType = result.device.type ? 'mobile' : 'desktop';

    console.log('GAME REAL LAUNCHER', {
      IP,
      clientType,
    });

    return this.softswissService.getRealLauncher(id, IP, clientType);
  }

  @Get('providers')
  @IsPublicApi()
  async getProviders() {
    return this.softswissService.getProviders();
  }

  @Get('logs')
  @IsPublicApi()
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
