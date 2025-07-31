import { Body, Controller, Post, Query, Req } from '@nestjs/common';
import { SoftswissService } from './services/softswiss.service';
import { Request } from 'express';
import { ApiProperty } from '@nestjs/swagger';
import { IsPublicApi } from 'src/auth/decorators/public-api.decorator';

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

  @Post('*')
  @IsPublicApi()
  async callback(
    @Body() body: CallbackData,
    @Query() query: CallbackQuery,
    @Req() req: Request,
  ) {
    const { method, url, headers } = req;

    return this.softswissService.unhandledWebhook(
      body,
      method,
      url,
      query,
      headers,
    );
  }
}
