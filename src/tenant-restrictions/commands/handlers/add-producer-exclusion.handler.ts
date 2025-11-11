import { CommandHandler, ICommandHandler } from "@nestjs/cqrs";
import { AddProducerExclusionCommand } from "../impl/add-producer-exclusion.command";
import { PrismaService } from "src/prisma/prisma.service";
import { ConflictException } from "@nestjs/common";

@CommandHandler(AddProducerExclusionCommand)
export class AddProducerExclusionHandler
  implements ICommandHandler<AddProducerExclusionCommand>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: AddProducerExclusionCommand) {
    const { tenantId, producerId, reason } = command;

    const existingExclusion = await this.prisma.producerExclusion.findUnique({
      where: {
        producerId_tenantId: { producerId, tenantId },
      },
    });

    if (existingExclusion) {
      throw new ConflictException(
        "Este productor ya está excluido para este casino.",
      );
    }

    return this.prisma.producerExclusion.create({
      data: {
        tenantId,
        producerId,
        reason,
      },
    });
  }
}