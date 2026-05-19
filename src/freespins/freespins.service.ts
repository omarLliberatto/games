import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  FreespinAudienceType,
  FreespinStatus,
  Prisma,
} from '@prisma/client';
import { addDays } from 'date-fns';

import { PlayersService } from '@common/services/players.service';
import { PrismaService } from '@db/prisma/prisma.service';

import { SoftswissFreespinsAdapter } from './adapters/softswiss-freespins.adapter';
import { AssignFreespinCampaignDto } from './dtos/assign-freespin-campaign.dto';
import {
  CreateFreespinCampaignDto,
  FreespinEligibilityRuleDto,
} from './dtos/create-freespin-campaign.dto';
import { IssueFreespinsDto } from './dtos/issue-freespins';
import { ListFreespinsDto } from './dtos/list-freespins.dto';
import { UpdateFreespinCampaignDto } from './dtos/update-freespin-campaign.dto';
import { IFreespinsAdapter, FreespinIssueGame } from './interfaces/adapter.interface';

const gameSelect = {
  id: true,
  title: true,
  externalId: true,
  producerName: true,
  category: true,
  thumbnails: true,
  hasFreespins: true,
} satisfies Prisma.GameSelect;

const campaignInclude = {
  game: {
    select: gameSelect,
  },
  audiences: true,
  eligibilityRules: true,
  _count: {
    select: {
      assignments: true,
    },
  },
} satisfies Prisma.FreespinCampaignInclude;

const assignmentInclude = {
  campaign: {
    include: {
      game: {
        select: gameSelect,
      },
    },
  },
  games: {
    include: {
      game: {
        select: {
          id: true,
          title: true,
          externalId: true,
          producerName: true,
          category: true,
          thumbnails: true,
        },
      },
    },
  },
} satisfies Prisma.FreespinInclude;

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
    const validUntil = this.parseFutureDate(
      data.validUntil,
      'validUntil must be a future date',
    );
    const games = await this.getSupportedGames(data.games);
    const adapter = this.getAdapter(games);
    const player = await this.playersService.getById(data.playerId, tenantId);

    const freespin = await this.prisma.freespin.create({
      data: {
        tenantId,
        playerId: data.playerId,
        spins: data.freespinsQuantity,
        betLevel: data.betLevel ?? 1,
        validUntil,
        status: FreespinStatus.ISSUED,
        assignedAt: new Date(),
        activatedAt: new Date(),
        issuedAt: new Date(),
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
        data: {
          status: FreespinStatus.FAILED,
          failureReason: this.getErrorMessage(error),
        },
      });
      throw error;
    }
  }

  async createCampaign(data: CreateFreespinCampaignDto, tenantId: string) {
    const validFrom = this.parseDate(data.validFrom, 'validFrom is invalid');
    const validTo = this.parseDate(data.validTo, 'validTo is invalid');
    this.assertDateRange(validFrom, validTo);

    const game = await this.getSupportedGame(data.gameId);

    return this.prisma.$transaction(async (tx) => {
      const campaign = await tx.freespinCampaign.create({
        data: {
          tenantId,
          name: data.name.trim(),
          displayNames: data.displayNames ?? Prisma.JsonNull,
          descriptions: data.descriptions ?? Prisma.JsonNull,
          gameId: game.id,
          triggerType: data.triggerType ?? 'MANUAL',
          spins: data.freespinsQuantity,
          betLevel: data.betLevel ?? 1,
          activationDays: data.activationDays ?? 7,
          expirationDays: data.expirationDays ?? 30,
          validFrom,
          validTo,
          isActive: data.isActive ?? true,
        },
        include: campaignInclude,
      });

      if (data.eligibilityRules?.length) {
        await this.createEligibilityRules(tx, campaign.id, tenantId, data.eligibilityRules);
      }

      return tx.freespinCampaign.findFirst({
        where: { id: campaign.id },
        include: campaignInclude,
      });
    });
  }

  async listCampaigns(tenantId: string) {
    return this.prisma.freespinCampaign.findMany({
      where: { tenantId },
      include: campaignInclude,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getCampaign(id: string, tenantId: string) {
    const campaign = await this.prisma.freespinCampaign.findFirst({
      where: { id, tenantId },
      include: campaignInclude,
    });

    if (!campaign) {
      throw new NotFoundException('Freespin campaign not found');
    }

    return campaign;
  }

  async updateCampaign(
    id: string,
    tenantId: string,
    data: UpdateFreespinCampaignDto,
  ) {
    const campaign = await this.getCampaign(id, tenantId);
    const validFrom = data.validFrom
      ? this.parseDate(data.validFrom, 'validFrom is invalid')
      : campaign.validFrom;
    const validTo = data.validTo
      ? this.parseDate(data.validTo, 'validTo is invalid')
      : campaign.validTo;
    this.assertDateRange(validFrom, validTo);

    const game = data.gameId ? await this.getSupportedGame(data.gameId) : null;

    const updateData: Prisma.FreespinCampaignUpdateInput = {
      ...(data.name !== undefined ? { name: data.name.trim() } : {}),
      ...(data.displayNames !== undefined ? { displayNames: data.displayNames } : {}),
      ...(data.descriptions !== undefined ? { descriptions: data.descriptions } : {}),
      ...(game ? { game: { connect: { id: game.id } } } : {}),
      ...(data.triggerType !== undefined ? { triggerType: data.triggerType } : {}),
      ...(data.freespinsQuantity !== undefined ? { spins: data.freespinsQuantity } : {}),
      ...(data.betLevel !== undefined ? { betLevel: data.betLevel } : {}),
      ...(data.activationDays !== undefined ? { activationDays: data.activationDays } : {}),
      ...(data.expirationDays !== undefined ? { expirationDays: data.expirationDays } : {}),
      ...(data.validFrom !== undefined ? { validFrom } : {}),
      ...(data.validTo !== undefined ? { validTo } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    };

    return this.prisma.$transaction(async (tx) => {
      if (data.eligibilityRules !== undefined) {
        await tx.freespinEligibilityRule.deleteMany({ where: { campaignId: id } });
        if (data.eligibilityRules.length) {
          await this.createEligibilityRules(tx, id, tenantId, data.eligibilityRules);
        }
      }

      return tx.freespinCampaign.update({
        where: { id },
        data: updateData,
        include: campaignInclude,
      });
    });
  }

  async updateCampaignActive(id: string, tenantId: string, isActive: boolean) {
    await this.getCampaign(id, tenantId);

    return this.prisma.freespinCampaign.update({
      where: { id },
      data: { isActive },
      include: campaignInclude,
    });
  }

  async assignCampaign(
    campaignId: string,
    tenantId: string,
    data: AssignFreespinCampaignDto,
  ) {
    const campaign = await this.prisma.freespinCampaign.findFirst({
      where: { id: campaignId, tenantId },
    });

    if (!campaign) {
      throw new NotFoundException('Freespin campaign not found');
    }

    if (!campaign.isActive) {
      throw new BadRequestException('Campaign is inactive');
    }

    if (campaign.validTo <= new Date()) {
      throw new BadRequestException('Campaign is expired');
    }

    const directPlayerIds = this.unique(data.playerIds ?? []);
    const segmentIds = this.unique(data.segmentIds ?? []);
    const categoryIds = this.unique(data.categoryIds ?? []);

    if (!directPlayerIds.length && !segmentIds.length && !categoryIds.length) {
      throw new BadRequestException('At least one audience is required');
    }

    const audience = await this.playersService.getFreespinAudiencePlayerIds({
      tenantId,
      playerIds: directPlayerIds,
      segmentIds,
      categoryIds,
    });
    const targetPlayerIds = this.unique(audience.playerIds ?? []);

    if (!targetPlayerIds.length) {
      throw new BadRequestException('No players matched the selected audience');
    }

    const existing = await this.prisma.freespin.findMany({
      where: {
        campaignId,
        playerId: { in: targetPlayerIds },
      },
      select: { playerId: true },
    });
    const existingPlayerIds = new Set(existing.map((item) => item.playerId));
    const newPlayerIds = targetPlayerIds.filter(
      (playerId) => !existingPlayerIds.has(playerId),
    );
    const activationDeadline = addDays(new Date(), campaign.activationDays);

    await this.prisma.$transaction(async (tx) => {
      await this.createAudienceSnapshot(tx, {
        campaignId,
        tenantId,
        directPlayerIds,
        segmentIds,
        categoryIds,
        playerCount: targetPlayerIds.length,
      });

      for (const playerId of newPlayerIds) {
        await tx.freespin.create({
          data: {
            tenantId,
            campaignId,
            playerId,
            spins: campaign.spins,
            betLevel: campaign.betLevel,
            status: FreespinStatus.PENDING_ACTIVATION,
            activationDeadline,
            payload: JSON.stringify({
              tenantId,
              campaignId,
            }),
            games: {
              create: [{ gameId: campaign.gameId }],
            },
          },
        });
      }
    });

    return {
      campaignId,
      matchedCount: targetPlayerIds.length,
      assignedCount: newPlayerIds.length,
      skippedCount: targetPlayerIds.length - newPlayerIds.length,
    };
  }

  async listAssignments(tenantId: string, query: ListFreespinsDto) {
    return this.prisma.freespin.findMany({
      where: {
        tenantId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.playerId ? { playerId: query.playerId } : {}),
      },
      include: assignmentInclude,
      orderBy: { assignedAt: 'desc' },
      take: 200,
    });
  }

  async getPlayerFreespins(
    playerId: string,
    tenantId: string,
    status?: FreespinStatus,
  ) {
    return this.prisma.freespin.findMany({
      where: {
        playerId,
        tenantId,
        ...(status ? { status } : {}),
      },
      include: assignmentInclude,
      orderBy: { assignedAt: 'desc' },
    });
  }

  async activatePlayerFreespin(
    assignmentId: string,
    playerId: string,
    tenantId: string,
  ) {
    const freespin = await this.prisma.freespin.findFirst({
      where: {
        id: assignmentId,
        playerId,
        tenantId,
      },
      include: {
        campaign: true,
        games: {
          select: {
            game: {
              include: {
                aggregator: true,
                producer: true,
              },
            },
          },
        },
      },
    });

    if (!freespin) {
      throw new NotFoundException('Freespin assignment not found');
    }

    if (freespin.status === FreespinStatus.ISSUED) {
      return freespin;
    }

    if (freespin.status !== FreespinStatus.PENDING_ACTIVATION) {
      throw new BadRequestException('Freespin assignment cannot be activated');
    }

    if (!freespin.campaign) {
      throw new BadRequestException('Freespin assignment has no campaign');
    }

    const now = new Date();
    if (freespin.activationDeadline && freespin.activationDeadline <= now) {
      await this.prisma.freespin.update({
        where: { id: freespin.id },
        data: { status: FreespinStatus.EXPIRED },
      });
      throw new BadRequestException('Freespin activation deadline expired');
    }

    if (!freespin.campaign.isActive) {
      throw new BadRequestException('Campaign is inactive');
    }

    if (now < freespin.campaign.validFrom) {
      throw new BadRequestException('Campaign is not active yet');
    }

    if (now >= freespin.campaign.validTo) {
      await this.prisma.freespin.update({
        where: { id: freespin.id },
        data: { status: FreespinStatus.EXPIRED },
      });
      throw new BadRequestException('Campaign is expired');
    }

    const games = freespin.games.map((item) => item.game);
    if (!games.length) {
      throw new BadRequestException('No games linked to freespin');
    }

    const validUntil = this.minDate(
      addDays(now, freespin.campaign.expirationDays),
      freespin.campaign.validTo,
    );
    if (validUntil <= now) {
      throw new BadRequestException('Freespin validity window is expired');
    }

    const adapter = this.getAdapter(games);
    const player = await this.playersService.getById(playerId, tenantId);

    try {
      await adapter.issue({ ...freespin, validUntil }, player, games);
      return this.prisma.freespin.update({
        where: { id: freespin.id },
        data: {
          status: FreespinStatus.ISSUED,
          validUntil,
          activatedAt: now,
          issuedAt: now,
          payload: JSON.stringify({
            tenantId,
            campaignId: freespin.campaignId,
            provider: games[0].producerName,
            games: games.map((game) => game.externalId),
          }),
        },
        include: assignmentInclude,
      });
    } catch (error) {
      await this.prisma.freespin.update({
        where: { id: freespin.id },
        data: {
          status: FreespinStatus.FAILED,
          failureReason: this.getErrorMessage(error),
        },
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
                producer: true,
              },
            },
          },
        },
      },
    });

    if (!freespin) throw new NotFoundException('Freespin not found');

    if (freespin.status === FreespinStatus.CANCELED) return freespin;

    if (
      freespin.status === FreespinStatus.PENDING_ACTIVATION ||
      freespin.status === FreespinStatus.FAILED ||
      freespin.status === FreespinStatus.EXPIRED
    ) {
      return this.prisma.freespin.update({
        where: { id: issueId },
        data: { status: FreespinStatus.CANCELED },
      });
    }

    if (freespin.status !== FreespinStatus.ISSUED) {
      throw new BadRequestException('Only issued freespins can be canceled');
    }

    const games = freespin.games.map((fg) => fg.game);

    if (!games.length)
      throw new BadRequestException('No games linked to freespin');

    const producerName = games[0].producerName;
    const adapter = this.getAdapter(games);

    await adapter.cancel(issueId, producerName);

    return this.prisma.freespin.update({
      where: { id: issueId },
      data: { status: FreespinStatus.CANCELED },
    });
  }

  private async getSupportedGame(gameId: string) {
    const game = await this.prisma.game.findFirst({
      where: { id: gameId },
      include: { aggregator: true, producer: true },
    });

    if (!game) {
      throw new BadRequestException('Game not found');
    }

    if (game.aggregator.code !== 'softswiss') {
      throw new BadRequestException('Only SoftSwiss games support freespin issue');
    }

    if (!game.hasFreespins) {
      throw new BadRequestException('This game does not support freespins');
    }

    return game;
  }

  private async getSupportedGames(gameIds: string[]) {
    const uniqueGameIds = this.unique(gameIds);
    if (!uniqueGameIds.length) {
      throw new BadRequestException('At least one game is required');
    }

    const games = await this.prisma.game.findMany({
      where: {
        id: { in: uniqueGameIds },
      },
      include: {
        aggregator: true,
        producer: true,
      },
    });

    if (games.length !== uniqueGameIds.length) {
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

    return games;
  }

  private async createEligibilityRules(
    tx: Prisma.TransactionClient,
    campaignId: string,
    tenantId: string,
    rules: FreespinEligibilityRuleDto[],
  ) {
    await tx.freespinEligibilityRule.createMany({
      data: rules.map((rule) => ({
        campaignId,
        tenantId,
        ruleType: rule.ruleType as any,
        operator: rule.operator as any,
        comparisonValues: rule.comparisonValues,
        currency: rule.currency ?? null,
        isLifetime: rule.isLifetime ?? false,
        durationValue: rule.durationValue ?? null,
        durationUnit: rule.durationUnit as any ?? null,
      })),
    });
  }

  private getAdapter(games: FreespinIssueGame[]) {
    const aggregatorName = games[0].aggregator.code;
    const adapter = this.adapters[aggregatorName];
    if (!adapter) {
      throw new BadRequestException('Adapter not found for game aggregator');
    }

    return adapter;
  }

  private parseDate(value: string, message: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(message);
    }
    return date;
  }

  private parseFutureDate(value: string, message: string) {
    const date = this.parseDate(value, message);
    if (date <= new Date()) {
      throw new BadRequestException(message);
    }
    return date;
  }

  private assertDateRange(validFrom: Date, validTo: Date) {
    if (validTo <= validFrom) {
      throw new BadRequestException('validTo must be after validFrom');
    }
  }

  private minDate(first: Date, second: Date) {
    return first <= second ? first : second;
  }

  private unique(values: string[]) {
    return [...new Set(values.filter(Boolean))];
  }

  private getErrorMessage(error: unknown) {
    return error instanceof Error ? error.message : 'Unknown error';
  }

  private async createAudienceSnapshot(
    tx: Prisma.TransactionClient,
    data: {
      campaignId: string;
      tenantId: string;
      directPlayerIds: string[];
      segmentIds: string[];
      categoryIds: string[];
      playerCount: number;
    },
  ) {
    const rows: Prisma.FreespinCampaignAudienceCreateManyInput[] = [];

    if (data.directPlayerIds.length) {
      rows.push({
        campaignId: data.campaignId,
        tenantId: data.tenantId,
        type: FreespinAudienceType.PLAYER,
        playerCount: data.directPlayerIds.length,
      });
    }

    data.segmentIds.forEach((segmentId) => {
      rows.push({
        campaignId: data.campaignId,
        tenantId: data.tenantId,
        type: FreespinAudienceType.SEGMENT,
        referenceId: segmentId,
        playerCount: data.playerCount,
      });
    });

    data.categoryIds.forEach((categoryId) => {
      rows.push({
        campaignId: data.campaignId,
        tenantId: data.tenantId,
        type: FreespinAudienceType.CATEGORY,
        referenceId: categoryId,
        playerCount: data.playerCount,
      });
    });

    if (rows.length) {
      await tx.freespinCampaignAudience.createMany({ data: rows });
    }
  }
}
