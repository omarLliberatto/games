import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';

import { PrismaService } from '@db/prisma/prisma.service';
import { CreateSessionForUserParams } from './types/create-session-for-user';

@Injectable()
export class GamesRepository {
  constructor(
    private prisma: PrismaService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) {}

  async findAll() {
    return this.prisma.game.findMany({
      omit: {
        providerId: true,
        producerId: true,
        devices: true,
        releasedAt: true,
        payout: true,
        volatilityRating: true,
        hitRate: true,
        hasFreespins: true,
        hasJackpot: true,
        lines: true,
        ways: true,
        recalledAt: true,
      },
      include: { producer: true },
    });
  }

  async findById(id: string) {
    const game = await this.prisma.game.findUnique({
      where: { id },
    });

    if (!game) throw new NotFoundException('Game not found');
  }

  findByExternalId(externalId: string) {
    return this.prisma.game.findFirst({
      where: { externalId },
    });
  }

  async createSessionForPlayer(data: CreateSessionForUserParams) {
    await this.findById(data.gameId);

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
