// [Contenido para games-ms/src/producers/producers.module.ts]

import { Module } from '@nestjs/common';
import { ProducersController } from './producers.controller';
import { ProducersService } from './producers.service';
import { ProducersRepository } from './producers.repository';
import { ProducersInternalController } from './producers.internal.controller';

@Module({
  imports: [], // No se necesita AuthModule aquí porque es Global
  controllers: [
    ProducersController,
    ProducersInternalController, // <-- AÑADIDO
  ],
  providers: [ProducersService, ProducersRepository],
})
export class ProducersModule {}