import { Module } from '@nestjs/common';
import { FreespinsService } from './freespins.service';
import { FreespinsController } from './freespins.controller';

import { SoftswissFreespinsAdapter } from './adapters/softswiss-freespins.adapter';
import { GamesModule } from 'src/games/games.module';

@Module({
  imports: [GamesModule],
  providers: [ FreespinsService, SoftswissFreespinsAdapter ],
  controllers: [FreespinsController]
})
export class FreespinsModule {}
