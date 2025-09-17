import { Injectable, Logger } from '@nestjs/common';
import { Prisma, Provider } from '@prisma/client';

import {
  IGameProviderAdapter,
  CanonicalGame,
} from '../interfaces/adapter.interface';

import { PrismaService } from '@db/prisma/prisma.service';
import { SoftswissService } from '../services/softswiss.service';

@Injectable()
export class SoftswissAdapter implements IGameProviderAdapter {
  private provider: Provider;
  public readonly providerCode = 'softswiss';

  constructor(
    private prisma: PrismaService,
    private softswissApi: SoftswissService,
  ) {
    this.getProvider().then((data) => (this.provider = data));
  }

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

    const thumbName = name.toLowerCase();
    return this.prisma.producer.create({
      data: {
        name,
        thumbnails: {
          small: {
            white: `https://usercontent.cc/logos/providers_small/white/${thumbName}.svg`,
            black: `https://usercontent.cc/logos/providers_small/black/${thumbName}.svg`,
            color: `https://usercontent.cc/logos/providers_small/color/${thumbName}.svg`,
          },
          default: {
            white: `https://usercontent.cc/logos/providers/white/${thumbName}.svg`,
            black: `https://usercontent.cc/logos/providers/black/${thumbName}.svg`,
            color: `https://usercontent.cc/logos/providers/color/${thumbName}.svg`,
          },
        },
      },
    });
  }

  async fetchAndTransformGames(): Promise<CanonicalGame[]> {
    const provider = await this.getProvider();
    const rawGamesData = await this.softswissApi.getAllGames();

    if (!provider) {
      Logger.error('SYNC SOFTSWISS ERROR: Provider not found');
      return [];
    }

    const canonicalGames: CanonicalGame[] = [];

    for (const provider of rawGamesData) {
      const producer = await this.getProducer(provider.name);

      const formattedGames = provider.games.map((raw) => {
        const canonicalGame: CanonicalGame = {
          externalId: `${provider.name}:${raw.id}`,
          providerId: this.provider.id,
          producerId: producer.id,
          codeName: raw.id,
          producerName: provider.name,
          title: raw.title,
          category: raw.category,
          theme: raw.theme,
          devices: raw.devices,
          live: !!raw.live,
          releasedAt: raw.released_at,
          payout: raw.payout ? new Prisma.Decimal(raw.payout) : undefined,
          volatilityRating: raw.volatility_rating,
          hitRate: raw.hit_rate,
          hasFreespins: !!raw.has_freespins,
          hasJackpot: !!raw.has_jackpot,
          lines: raw.lines ? Number(raw.lines) : undefined,
          ways: raw.ways ? Number(raw.ways) : undefined,
          active: !raw.recalled_at,
          recalledAt: raw.recalled_at,
          thumbnails: {
            vertical: null,
            square: `https://usercontent.cc/i/s3/${provider.name}/${raw.id}.webp`,
            background: `https://usercontent.cc/b/${provider.name}/${raw.id}.jpg`,
            horizontal: `https://usercontent.cc/i/s2/${provider.name}/${raw.id}.webp`,
          },
        };

        return canonicalGame;
      });

      canonicalGames.push(...formattedGames);
    }

    return canonicalGames;
  }
}
