import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { AddProducerExclusionCommand } from '../impl/add-producer-exclusion.command';
import { PrismaService } from 'src/prisma/prisma.service';
import { ConflictException } from '@nestjs/common';
import { PlayersService } from 'src/common/services/players.service';

@CommandHandler(AddProducerExclusionCommand)
export class AddProducerExclusionHandler
  implements ICommandHandler<AddProducerExclusionCommand>
{
  constructor(
    private readonly prisma: PrismaService,
    private readonly playersService: PlayersService,
  ) {}

  async execute(command: AddProducerExclusionCommand) {
    const { tenantId, producerId, reason } = command;
    const normalizedReason = reason?.trim() || undefined;

    const existingExclusion = await this.prisma.producerExclusion.findUnique({
      where: {
        producerId_tenantId: { producerId, tenantId },
      },
    });

    if (existingExclusion) {
      throw new ConflictException(
        'Este productor ya está excluido para este casino.',
      );
    }

    const exclusion = await this.prisma.producerExclusion.create({
      data: {
        tenantId,
        producerId,
        reason: normalizedReason,
      },
    });

    await this.playersService.terminateGameSessions({
      tenantId,
      scope: 'PROVIDER_TENANT',
      providerId: producerId,
      reason: normalizedReason ?? 'Proveedor bloqueado para el casino.',
      message:
        'La sesión de juego ha finalizado debido a que el contenido ya no se encuentra disponible.',
      syncBalanceBeforeClose: true,
    });

    return exclusion;
  }
}
