import { CommandHandler, ICommandHandler } from "@nestjs/cqrs";
import { AddGameExclusionCommand } from "../impl/add-game-exclusion.command";
import { PrismaService } from "src/prisma/prisma.service";
import { ConflictException } from "@nestjs/common";

@CommandHandler(AddGameExclusionCommand)
export class AddGameExclusionHandler
  implements ICommandHandler<AddGameExclusionCommand>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: AddGameExclusionCommand) {
    const { tenantId, gameId, reason } = command;

    const existingExclusion = await this.prisma.gameExclusion.findUnique({
      where: {
        gameId_tenantId: { gameId, tenantId },
      },
    });

    if (existingExclusion) {
      throw new ConflictException(
        "Este juego ya está excluido para este casino.",
      );
    }

    return this.prisma.gameExclusion.create({
      data: {
        tenantId,
        gameId,
        reason,
      },
    });
  }
}