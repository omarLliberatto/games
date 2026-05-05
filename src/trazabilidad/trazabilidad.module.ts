import { Module } from '@nestjs/common';
import {
  TrazabilidadController,
  TrazabilidadInternalController,
} from './trazabilidad.controller';
import { TrazabilidadService } from './trazabilidad.service';

@Module({
  controllers: [TrazabilidadController, TrazabilidadInternalController],
  providers: [TrazabilidadService],
})
export class TrazabilidadModule {}
