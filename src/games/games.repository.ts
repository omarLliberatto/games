import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';

import { PrismaService } from '@db/prisma/prisma.service';
import { CreateSessionForUserParams } from './dtos/create-session-for-user';

@Injectable()
export class GamesRepository {
  constructor(
    private prisma: PrismaService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) {}

  async findAll() {
    return this.prisma.game.findMany({
      select: {
        id: true,
        title: true,
        category: true,
        externalId: true,
        theme: true,
        live: true,
        active: true,
      },
    });
  }

  async findById(id: string) {
    return this.prisma.game.findUnique({
      where: { id },
    });
  }

  findByExternalId(externalId: string) {
    return this.prisma.game.findFirst({
      where: { externalId },
    });
  }

  createSessionForPlayer(data: CreateSessionForUserParams) {
    return this.prisma.playerGameSession.create({
      data: {
        gameId: data.gameId,
        playerIp: data.playerIp,
        clientType: data.clientType,
        playerId: data.playerId,
        tenantId: '57761d22-05ac-4de8-951e-95f749fcc3b7',
      },
      include: {
        game: true,
      },
    });
  }
}
