import { CommandHandler, ICommandHandler } from "@nestjs/cqrs";
import { RemoveGameExclusionCommand } from "../impl/remove-game-exclusion.command";
import { PrismaService } from "src/prisma/prisma.service";
import { NotFoundException } from "@nestjs/common";

@CommandHandler(RemoveGameExclusionCommand)
export class RemoveGameExclusionHandler
  implements ICommandHandler<RemoveGameExclusionCommand>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: RemoveGameExclusionCommand) {
    const exclusion = await this.prisma.gameExclusion.findFirst({
      where: {
        id: command.exclusionId,
        ...(command.tenantId ? { tenantId: command.tenantId } : {}),
      },
    });

    if (!exclusion) {
      throw new NotFoundException("Exclusión no encontrada.");
    }

    return this.prisma.gameExclusion.delete({
      where: { id: command.exclusionId },
    });
  }
}
