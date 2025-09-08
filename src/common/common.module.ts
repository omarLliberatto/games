import { Global, Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { MockPlayersService } from './mock/mock-players.service';
import { SoftSwissHttpService } from './services/softswiss-http.service';

@Global()
@Module({
  imports: [HttpModule],
  exports: [MockPlayersService, SoftSwissHttpService],
  providers: [MockPlayersService, SoftSwissHttpService],
})
export class CommonModule {}
