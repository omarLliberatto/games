import { Global, Module } from '@nestjs/common';
import { MockPlayersService } from './mock/mock-players.service';

@Global()
@Module({
  providers: [MockPlayersService],
  exports: [MockPlayersService],
})
export class CommonModule {}
