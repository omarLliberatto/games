import { CommandHandler, ICommandHandler } from "@nestjs/cqrs";
import { RemoveProducerExclusionCommand } from "../impl/remove-producer-exclusion.command";
import { PrismaService } from "src/prisma/prisma.service";
import { NotFoundException } from "@nestjs/common";

@CommandHandler(RemoveProducerExclusionCommand)
export class RemoveProducerExclusionHandler
  implements ICommandHandler<RemoveProducerExclusionCommand>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: RemoveProducerExclusionCommand) {
    const exclusion = await this.prisma.producerExclusion.findFirst({
      where: {
        id: command.exclusionId,
        ...(command.tenantId ? { tenantId: command.tenantId } : {}),
      },
    });

    if (!exclusion) {
      throw new NotFoundException("Exclusión no encontrada.");
    }

    return this.prisma.producerExclusion.delete({
      where: { id: command.exclusionId },
    });
  }
}
