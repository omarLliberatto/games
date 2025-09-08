import { PrismaService } from '@db/prisma/prisma.service';
import {
  IGameProviderAdapter,
  CanonicalGame,
} from '../interfaces/adapter.interface';

import { SoftswissService } from '../services/softswiss.service';
import { Prisma, Producer } from '@prisma/client';
import { lastValueFrom } from 'rxjs';
import { Logger } from '@nestjs/common';

export class SoftswissAdapter implements IGameProviderAdapter {
  private readonly providerCode = 'softswiss';

  constructor(
    private prisma: PrismaService,
    private softswissApi: SoftswissService,
  ) {}

  getProvider() {
    return this.prisma.provider.findUnique({
      where: { code: this.providerCode },
    });
  }

  async getProducer(name: string) {
    name = name.trim().toUpperCase();

    const producer = await this.prisma.producer.findUnique({
      where: { name },
    });

    if (producer) return producer;

    return this.prisma.producer.create({
      data: { name },
    });
  }

  async fetchAndTransformGames(): Promise<CanonicalGame[]> {
    const rawGamesData = await this.softswissApi.getAllGames();
    const provider = await this.getProvider();

    if (!provider) {
      Logger.error('SYNC SOFTSWISS ERROR: Provider not found');
      return [];
    }

    const transformedGames = await Promise.all(
      rawGamesData.map(async (raw) => {
        const producer = await this.getProducer(raw.producer);

        const canonicalGame: CanonicalGame = {
          externalId: raw.id,
          providerId: provider.id,
          producerId: producer.id,
          title: raw.title,
          category: raw.category,
          theme: raw.theme,
          devices: raw.devices,
          live: !!raw.live,
          releasedAt: raw.released_at,
          payout: raw.payout ? new Prisma.Decimal(raw.payout) : undefined,
          volatilityRating: raw.volatility_rating,
          hitRate: raw.hit_rate,
          hasFreespins: raw.has_freespins,
          hasJackpot: raw.has_jackpot,
          lines: raw.lines ? Number(raw.lines) : undefined,
          ways: raw.ways ? Number(raw.ways) : undefined,
          active: !raw.recalled_at,
          recalledAt: raw.recalled_at,
        };

        return canonicalGame;
      }),
    );

    return transformedGames;
  }
}
