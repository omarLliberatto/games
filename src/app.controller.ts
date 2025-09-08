import { Controller, Get } from '@nestjs/common';
import { SoftswissService } from './softswiss/services/softswiss.service';

@Controller()
export class AppController {
  constructor(private softswissService: SoftswissService) {}

  @Get('soft-sync')
  async softSync() {
    return 'Hello World';
  }
}
