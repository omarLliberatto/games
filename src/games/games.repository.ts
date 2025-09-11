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
    const games = await this.prisma.game.findMany({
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

    return games.map((game) => {
      // TODO: This will work only for softswiss
      const [producerName, gameIdentifier] = game.externalId.split(':');

      return {
        ...game,
        thumbnails: {
          square: `https://usercontent.cc/i/s3/${producerName}/${gameIdentifier}.webp`,
          background: `https://usercontent.cc/b/${producerName}/${gameIdentifier}.jpg`,
          horizontal: `https://usercontent.cc/i/s2/${producerName}/${gameIdentifier}.webp`,
        },
      };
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
