import { BadRequestException, Inject, Injectable } from '@nestjs/common';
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
      'softswiss': softswissAdapter
    }
  }

  async issueFreespin(data: IssueFreespinsDto, tenantId: string) {
    const games = await this.prisma.game.findMany({
      where: {
        id: { in: data.games }
      },
      include: {
        aggregator: true,
        producer: true,
      }
    })

    for (let game of games) {
      const adapter = this.adapters[game.aggregator.code]

      if (!adapter)
        throw new BadRequestException('Adapter not found for game aggregator')

      const freespin = await this.prisma.freespin.create({
        data: {
          playerId: data.playerId,
          spins: data.freespinsQuantity,
          betLevel: 1,
          validUntil: data.validUntil,
          games: {
            create: {
              gameId: game.id,
            }
          }
        }
      })

      const player = await this.playersService.getById(data.playerId, tenantId);

      await adapter.issue(freespin, player, game)
        .catch(async (error) => {
          await this.prisma.freespin.update({
            where: { id: freespin.id },
            data: { status: 'FAILED' }
          })
          throw error
        });
      return freespin;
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
              }
            },
          }
        },
      }
    })

    const games = freespin.games.map((fg) => fg.game)

    if (!games.length) throw new BadRequestException('No games linked to freespin')

    // TODO: what if linked games are from different producers?
    const producerName = games[0].producerName;
    const aggregatorName = games[0].aggregator.code;
    const adapter = this.adapters[aggregatorName];

    await adapter.cancel(issueId, producerName);

    return this.prisma.freespin.update({
      where: {
        id: issueId
      },
      data: { status: 'CANCELED' }
    })
  }
}
