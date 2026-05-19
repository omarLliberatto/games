import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { IFreespinsAdapter } from './interfaces/adapter.interface';
import { PrismaService } from '@db/prisma/prisma.service';
import { SoftswissFreespinsAdapter } from './adapters/softswiss-freespins.adapter';
import { IssueFreespinsDto } from './dtos/issue-freespins';
import { PlayersService } from '@common/services/players.service';

@Injectable()
export class FreespinsService {
  private adapters: Record<string, IFreespinsAdapter>;

  constructor(
    private softswissAdapter: SoftswissFreespinsAdapter,
    private prisma: PrismaService,
    private playersService: PlayersService,
  ) {
    this.adapters = {
      softswiss: softswissAdapter,
    };
  }

  async issueFreespin(data: IssueFreespinsDto, tenantId: string) {
    const gameIds = [...new Set(data.games)];
    if (!gameIds.length) {
      throw new BadRequestException('At least one game is required');
    }

    const validUntil = new Date(data.validUntil);
    if (Number.isNaN(validUntil.getTime()) || validUntil <= new Date()) {
      throw new BadRequestException('validUntil must be a future date');
    }

    const games = await this.prisma.game.findMany({
      where: {
        id: { in: gameIds },
      },
      include: {
        aggregator: true,
        producer: true,
      },
    });

    if (games.length !== gameIds.length) {
      throw new BadRequestException('One or more games were not found');
    }

    const unsupportedAggregator = games.find(
      (game) => game.aggregator.code !== 'softswiss',
    );
    if (unsupportedAggregator) {
      throw new BadRequestException(
        'Only SoftSwiss games support freespin issue',
      );
    }

    const unsupportedFreespins = games.find((game) => !game.hasFreespins);
    if (unsupportedFreespins) {
      throw new BadRequestException(
        'One or more games do not support freespins',
      );
    }

    const producerNames = new Set(games.map((game) => game.producerName));
    if (producerNames.size !== 1) {
      throw new BadRequestException(
        'All freespin games must belong to the same provider',
      );
    }

    const aggregatorName = games[0].aggregator.code;
    const adapter = this.adapters[aggregatorName];
    if (!adapter) {
      throw new BadRequestException('Adapter not found for game aggregator');
    }

    const player = await this.playersService.getById(data.playerId, tenantId);
    const freespin = await this.prisma.freespin.create({
      data: {
        playerId: data.playerId,
        spins: data.freespinsQuantity,
        betLevel: data.betLevel ?? 1,
        validUntil,
        payload: JSON.stringify({
          tenantId,
          provider: games[0].producerName,
          games: games.map((game) => game.externalId),
        }),
        games: {
          create: games.map((game) => ({
            gameId: game.id,
          })),
        },
      },
      include: {
        games: {
          include: {
            game: true,
          },
        },
      },
    });

    try {
      await adapter.issue(freespin, player, games);
      return freespin;
    } catch (error) {
      await this.prisma.freespin.update({
        where: { id: freespin.id },
        data: { status: 'FAILED' },
      });
      throw error;
    }
  }

  async cancelFreespin(issueId: string) {
    const freespin = await this.prisma.freespin.findUnique({
      where: { id: issueId },
      include: {
        games: {
          select: {
            game: {
              include: {
                aggregator: true,
              },
            },
          },
        },
      },
    });

    if (!freespin) throw new NotFoundException('Freespin not found');

    if (freespin.status === 'CANCELED') return freespin;

    const games = freespin.games.map((fg) => fg.game);

    if (!games.length)
      throw new BadRequestException('No games linked to freespin');

    const producerName = games[0].producerName;
    const aggregatorName = games[0].aggregator.code;
    const adapter = this.adapters[aggregatorName];
    if (!adapter) {
      throw new BadRequestException('Adapter not found for game aggregator');
    }

    await adapter.cancel(issueId, producerName);

    return this.prisma.freespin.update({
      where: {
        id: issueId,
      },
      data: { status: 'CANCELED' },
    });
  }
}
