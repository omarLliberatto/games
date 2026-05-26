import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { FreespinAudienceType, FreespinStatus, Prisma } from '@prisma/client';
import { addDays } from 'date-fns';
import axios from 'axios';

import { PlayersService } from '@common/services/players.service';
import { TenantTimezoneService } from '@common/services/tenant-timezone.service';
import {
  AvailabilitySchedule,
  describeScheduleForPlayer,
  evaluateSchedule,
  validateScheduleShape,
} from '@common/utils/availability-schedule';
import { PrismaService } from '@db/prisma/prisma.service';
import { GamesService } from 'src/games/games.service';

import { SoftswissFreespinsAdapter } from './adapters/softswiss-freespins.adapter';
import { AssignFreespinCampaignDto } from './dtos/assign-freespin-campaign.dto';
import { CreateFreespinCampaignDto } from './dtos/create-freespin-campaign.dto';
import { IssueFreespinsDto } from './dtos/issue-freespins';
import { InternalAssignFreespinCampaignDto } from './dtos/internal-assign-freespin-campaign.dto';
import { ListFreespinsDto } from './dtos/list-freespins.dto';
import { UpdateFreespinCampaignDto } from './dtos/update-freespin-campaign.dto';
import {
  IFreespinsAdapter,
  FreespinIssueGame,
} from './interfaces/adapter.interface';
import { SqsEventTypes } from 'src/submodules/sm-play-common/types/sqs-event-types';

const gameSelect = {
  id: true,
  title: true,
  externalId: true,
  producerName: true,
  category: true,
  thumbnails: true,
  hasFreespins: true,
  producerId: true,
} satisfies Prisma.GameSelect;

const campaignSelect = {
  id: true,
  tenantId: true,
  name: true,
  displayName: true,
  description: true,
  displayNames: true,
  descriptions: true,
  imageUrl: true,
  mobileImageUrl: true,
  spins: true,
  betLevel: true,
  activationDays: true,
  expirationDays: true,
  maxPrizeAmount: true,
  maxClaims: true,
  maxClaimsPerPlayer: true,
  isActive: true,
  validFrom: true,
  validTo: true,
  availabilitySchedule: true,
  createdAt: true,
  updatedAt: true,
  games: {
    include: {
      game: { select: gameSelect },
    },
  },
  audiences: true,
  _count: { select: { assignments: true } },
} satisfies Prisma.FreespinCampaignSelect;

const campaignIssueSelect = {
  id: true,
  tenantId: true,
  imageUrl: true,
  spins: true,
  betLevel: true,
  activationDays: true,
  maxClaims: true,
  maxClaimsPerPlayer: true,
  isActive: true,
  validTo: true,
  availabilitySchedule: true,
  games: { select: { gameId: true } },
} satisfies Prisma.FreespinCampaignSelect;

const activationCampaignSelect = {
  id: true,
  tenantId: true,
  isActive: true,
  validFrom: true,
  validTo: true,
  availabilitySchedule: true,
  expirationDays: true,
  maxClaims: true,
  maxClaimsPerPlayer: true,
} satisfies Prisma.FreespinCampaignSelect;

const assignmentInclude = {
  campaign: {
    select: campaignSelect,
  },
  games: {
    include: {
      game: {
        select: {
          id: true,
          title: true,
          externalId: true,
          producerName: true,
          producerId: true,
          category: true,
          thumbnails: true,
        },
      },
    },
  },
} satisfies Prisma.FreespinInclude;

type FreespinClaimClient = Pick<Prisma.TransactionClient, 'freespin'>;

type CampaignClaimLimits = {
  id: string;
  maxClaims?: number | null;
  maxClaimsPerPlayer?: number | null;
};

const claimCountingStatuses = [
  FreespinStatus.PENDING_ACTIVATION,
  FreespinStatus.ISSUED,
  FreespinStatus.FINISHED,
];

// Extra metadata stored in imageUrl when DB columns don't exist yet
const META_PREFIX = '__meta:';

function parseMeta(imageUrl: string | null | undefined): Record<string, any> {
  if (!imageUrl?.startsWith(META_PREFIX)) return {};
  try {
    return JSON.parse(imageUrl.slice(META_PREFIX.length));
  } catch {
    return {};
  }
}

function buildMeta(
  existing: Record<string, any>,
  updates: Record<string, any>,
): string {
  return META_PREFIX + JSON.stringify({ ...existing, ...updates });
}

// Build a response that includes the new API shape on top of the old DB shape
function enrichCampaign(campaign: any) {
  const firstGame = campaign.games?.[0]?.game ?? null;
  const meta = parseMeta(campaign.imageUrl);
  return {
    ...campaign,
    gameId: firstGame?.id ?? null,
    game: firstGame,
    displayNames:
      campaign.displayNames ??
      meta.displayNames ??
      (campaign.displayName ? { es: campaign.displayName } : null),
    descriptions:
      campaign.descriptions ??
      meta.descriptions ??
      (campaign.description ? { es: campaign.description } : null),
    triggerType: meta.triggerType ?? 'MANUAL',
    namesMode: meta.namesMode ?? null,
    eligibilityRules: meta.eligibilityRules ?? [],
    maxPrizeAmount:
      campaign.maxPrizeAmount !== null && campaign.maxPrizeAmount !== undefined
        ? Number(campaign.maxPrizeAmount)
        : null,
    maxClaims: campaign.maxClaims ?? null,
    maxClaimsPerPlayer: campaign.maxClaimsPerPlayer ?? null,
  };
}

function enrichAssignment(assignment: any) {
  if (!assignment.campaign) return assignment;
  return { ...assignment, campaign: enrichCampaign(assignment.campaign) };
}

@Injectable()
export class FreespinsService {
  private readonly logger = new Logger(FreespinsService.name);
  private adapters: Record<string, IFreespinsAdapter>;

  constructor(
    private softswissAdapter: SoftswissFreespinsAdapter,
    private prisma: PrismaService,
    private playersService: PlayersService,
    private gamesService: GamesService,
    private tenantTimezoneService: TenantTimezoneService,
  ) {
    this.adapters = { softswiss: softswissAdapter };
  }

  private normalizeSchedule(value: unknown): AvailabilitySchedule | null | undefined {
    if (value === undefined) return undefined;
    try {
      return validateScheduleShape(value);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'availabilitySchedule is invalid.';
      throw new BadRequestException(message);
    }
  }

  private async assertScheduleAvailableNow(
    schedule: unknown,
    tenantId: string,
  ): Promise<void> {
    const normalized = (schedule ?? null) as AvailabilitySchedule | null;
    if (!normalized) return;
    const timezone = await this.tenantTimezoneService.getTimezone(tenantId);
    const evaluation = evaluateSchedule(normalized, new Date(), timezone);
    if (!evaluation.available) {
      throw new BadRequestException(describeScheduleForPlayer(normalized));
    }
  }

  @OnEvent(SqsEventTypes.PLAYER_LOGIN)
  async onPlayerLogin(event: any) {
    await this.assignTriggeredCampaigns(event, 'LOGIN');
  }

  @OnEvent(SqsEventTypes.PLAYER_REGISTER)
  @OnEvent(SqsEventTypes.PLAYER_REGISTERED)
  async onPlayerRegister(event: any) {
    await this.assignTriggeredCampaigns(event, 'REGISTER');
  }

  @OnEvent(SqsEventTypes.PLAYER_VERIFIED)
  @OnEvent(SqsEventTypes.PLAYER_KYC_VERIFIED)
  async onPlayerVerified(event: any) {
    await this.assignTriggeredCampaigns(event, 'VERIFICATION');
  }

  @OnEvent(SqsEventTypes.PLAYER_BIRTHDAY)
  async onPlayerBirthday(event: any) {
    await this.assignTriggeredCampaigns(event, 'BIRTHDAY');
  }

  @OnEvent(SqsEventTypes.PLAYER_DEPOSIT)
  @OnEvent(SqsEventTypes.PLAYER_DEPOSIT_COMPLETED)
  async onPlayerDeposit(event: any) {
    await this.assignTriggeredCampaigns(event, 'DEPOSIT');
  }

  async issueFreespin(data: IssueFreespinsDto, tenantId: string) {
    const validUntil = this.parseFutureDate(
      data.validUntil,
      'validUntil must be a future date',
    );
    const games = await this.getSupportedGames(data.games);
    const adapter = this.getAdapter(games);
    const player = await this.gamesService.assertPlayerCanLaunchGames({
      playerId: data.playerId,
      gameIds: games.map((game) => game.id),
      tenantId,
    });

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
          games: games.map((g) => g.externalId),
        }),
        games: {
          create: games.map((g) => ({ gameId: g.id })),
        },
      },
      include: { games: { include: { game: true } } },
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

    // Accept either new single gameId or legacy games array
    const gameIds = data.gameId ? [data.gameId] : (data.games ?? []);
    const games = await this.getSupportedGames(gameIds);

    // Map multilingual names to legacy single-value fields (use ES as primary)
    const displayName =
      data.displayNames?.es || data.displayName || data.name.trim();
    const description = data.descriptions?.es || data.description || undefined;

    const imageUrl = buildMeta(
      {},
      {
        triggerType: data.triggerType ?? 'MANUAL',
        ...(data.namesMode !== undefined ? { namesMode: data.namesMode } : {}),
        eligibilityRules: data.eligibilityRules ?? [],
      },
    );

    try {
      const campaign = await this.prisma.freespinCampaign.create({
        data: {
          tenantId,
          name: data.name.trim(),
          displayName,
          description,
          ...(data.displayNames !== undefined
            ? { displayNames: data.displayNames }
            : {}),
          ...(data.descriptions !== undefined
            ? { descriptions: data.descriptions }
            : {}),
          imageUrl,
          spins: data.freespinsQuantity,
          betLevel: data.betLevel ?? 1,
          activationDays: data.activationDays ?? 7,
          expirationDays: data.expirationDays ?? 30,
          ...(data.maxPrizeAmount !== undefined
            ? {
                maxPrizeAmount:
                  data.maxPrizeAmount === null
                    ? null
                    : new Prisma.Decimal(data.maxPrizeAmount),
              }
            : {}),
          ...(data.maxClaims !== undefined
            ? { maxClaims: data.maxClaims }
            : {}),
          ...(data.maxClaimsPerPlayer !== undefined
            ? { maxClaimsPerPlayer: data.maxClaimsPerPlayer }
            : {}),
          validFrom,
          validTo,
          isActive: data.isActive ?? true,
          ...(data.availabilitySchedule !== undefined
            ? {
                availabilitySchedule: this.normalizeSchedule(
                  data.availabilitySchedule,
                ) as Prisma.InputJsonValue | null,
              }
            : {}),
          games: {
            create: games.map((g) => ({ gameId: g.id })),
          },
        },
        select: campaignSelect,
      });
      return enrichCampaign(campaign);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new BadRequestException(
            `Ya existe una promoción con el nombre "${data.name}" para este tenant.`,
          );
        }
        throw new BadRequestException(
          `DB error ${error.code}: ${error.message}`,
        );
      }
      if (error instanceof Prisma.PrismaClientValidationError) {
        throw new BadRequestException(`Prisma validation: ${error.message}`);
      }
      throw error;
    }
  }

  async listCampaigns(tenantId: string) {
    const campaigns = await this.prisma.freespinCampaign.findMany({
      where: { tenantId },
      select: campaignSelect,
      orderBy: { createdAt: 'desc' },
    });
    return campaigns.map(enrichCampaign);
  }

  async getCampaign(id: string, tenantId: string) {
    const campaign = await this.prisma.freespinCampaign.findFirst({
      where: { id, tenantId },
      select: campaignSelect,
    });

    if (!campaign) throw new NotFoundException('Freespin campaign not found');
    return enrichCampaign(campaign);
  }

  async updateCampaign(
    id: string,
    tenantId: string,
    data: UpdateFreespinCampaignDto,
  ) {
    const existing = await this.prisma.freespinCampaign.findFirst({
      where: { id, tenantId },
      select: { id: true, validFrom: true, validTo: true, imageUrl: true },
    });
    if (!existing) throw new NotFoundException('Freespin campaign not found');

    const validFrom = data.validFrom
      ? this.parseDate(data.validFrom, 'validFrom is invalid')
      : existing.validFrom;
    const validTo = data.validTo
      ? this.parseDate(data.validTo, 'validTo is invalid')
      : existing.validTo;
    this.assertDateRange(validFrom, validTo);

    const gameIds = data.gameId ? [data.gameId] : (data.games ?? null);
    const games = gameIds ? await this.getSupportedGames(gameIds) : null;

    const displayName = data.displayNames?.es || data.displayName;
    const description = data.descriptions?.es || data.description;

    // Merge triggerType, namesMode and eligibilityRules into metadata stored in imageUrl
    const currentMeta = parseMeta(existing.imageUrl);
    const metaUpdates = {
      ...(data.triggerType !== undefined
        ? { triggerType: data.triggerType }
        : {}),
      ...(data.namesMode !== undefined ? { namesMode: data.namesMode } : {}),
      ...(data.eligibilityRules !== undefined
        ? { eligibilityRules: data.eligibilityRules }
        : {}),
    };
    const hasMetaUpdates = Object.keys(metaUpdates).length > 0;
    const newMeta = hasMetaUpdates
      ? buildMeta(currentMeta, metaUpdates)
      : existing.imageUrl;

    const updateData: Prisma.FreespinCampaignUpdateInput = {
      ...(data.name !== undefined ? { name: data.name.trim() } : {}),
      ...(displayName !== undefined ? { displayName } : {}),
      ...(description !== undefined
        ? { description: description || null }
        : {}),
      ...(data.displayNames !== undefined
        ? { displayNames: data.displayNames }
        : {}),
      ...(data.descriptions !== undefined
        ? { descriptions: data.descriptions }
        : {}),
      ...(hasMetaUpdates ? { imageUrl: newMeta } : {}),
      ...(data.freespinsQuantity !== undefined
        ? { spins: data.freespinsQuantity }
        : {}),
      ...(data.betLevel !== undefined ? { betLevel: data.betLevel } : {}),
      ...(data.activationDays !== undefined
        ? { activationDays: data.activationDays }
        : {}),
      ...(data.expirationDays !== undefined
        ? { expirationDays: data.expirationDays }
        : {}),
      ...(data.maxPrizeAmount !== undefined
        ? {
            maxPrizeAmount:
              data.maxPrizeAmount === null
                ? null
                : new Prisma.Decimal(data.maxPrizeAmount),
          }
        : {}),
      ...(data.maxClaims !== undefined ? { maxClaims: data.maxClaims } : {}),
      ...(data.maxClaimsPerPlayer !== undefined
        ? { maxClaimsPerPlayer: data.maxClaimsPerPlayer }
        : {}),
      ...(data.validFrom !== undefined ? { validFrom } : {}),
      ...(data.validTo !== undefined ? { validTo } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      ...(data.availabilitySchedule !== undefined
        ? {
            availabilitySchedule: this.normalizeSchedule(
              data.availabilitySchedule,
            ) as Prisma.InputJsonValue | null,
          }
        : {}),
    };

    const campaign = await this.prisma.$transaction(async (tx) => {
      if (games) {
        await tx.freespinCampaignGame.deleteMany({ where: { campaignId: id } });
      }
      return tx.freespinCampaign.update({
        where: { id },
        data: {
          ...updateData,
          ...(games
            ? { games: { create: games.map((g) => ({ gameId: g.id })) } }
            : {}),
        },
        select: campaignSelect,
      });
    });

    return enrichCampaign(campaign);
  }

  async updateCampaignActive(id: string, tenantId: string, isActive: boolean) {
    await this.prisma.freespinCampaign.findFirstOrThrow({
      where: { id, tenantId },
      select: { id: true },
    });
    const campaign = await this.prisma.freespinCampaign.update({
      where: { id },
      data: { isActive },
      select: campaignSelect,
    });
    return enrichCampaign(campaign);
  }

  async assignCampaign(
    campaignId: string,
    tenantId: string,
    data: AssignFreespinCampaignDto,
  ) {
    const campaign = await this.prisma.freespinCampaign.findFirst({
      where: { id: campaignId, tenantId },
      select: campaignIssueSelect,
    });

    if (!campaign) throw new NotFoundException('Freespin campaign not found');
    if (!campaign.isActive)
      throw new BadRequestException('Campaign is inactive');
    if (campaign.validTo <= new Date())
      throw new BadRequestException('Campaign is expired');

    await this.assertScheduleAvailableNow(campaign.availabilitySchedule, tenantId);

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
      where: { campaignId, playerId: { in: targetPlayerIds } },
      select: { playerId: true },
    });
    const existingPlayerIds = new Set(existing.map((item) => item.playerId));
    const newPlayerIds = targetPlayerIds.filter(
      (p) => !existingPlayerIds.has(p),
    );
    const activationDeadline = addDays(new Date(), campaign.activationDays);
    const gameIds = campaign.games.map((g) => g.gameId);

    await this.assertCampaignClaimCapacity(
      this.prisma as unknown as FreespinClaimClient,
      campaign,
      newPlayerIds,
    );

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
            payload: JSON.stringify({ tenantId, campaignId }),
            games: {
              create: gameIds.map((gameId) => ({ gameId })),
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

  async assignCampaignToPlayerInternal(
    campaignId: string,
    data: InternalAssignFreespinCampaignDto,
  ) {
    const campaign = await this.prisma.freespinCampaign.findFirst({
      where: { id: campaignId, tenantId: data.tenantId },
      select: campaignIssueSelect,
    });

    if (!campaign) throw new NotFoundException('Freespin campaign not found');
    if (!campaign.isActive)
      throw new BadRequestException('Campaign is inactive');
    if (campaign.validTo <= new Date())
      throw new BadRequestException('Campaign is expired');

    await this.assertScheduleAvailableNow(campaign.availabilitySchedule, data.tenantId);

    const existing = await this.prisma.freespin.findUnique({
      where: {
        campaignId_playerId: {
          campaignId,
          playerId: data.playerId,
        },
      },
      include: assignmentInclude,
    });

    if (existing) return enrichAssignment(existing);

    const activationDeadline = addDays(new Date(), campaign.activationDays);
    const gameIds = campaign.games.map((game) => game.gameId);
    if (!gameIds.length) throw new BadRequestException('Campaign has no games');

    await this.assertCampaignClaimCapacity(
      this.prisma as unknown as FreespinClaimClient,
      campaign,
      [data.playerId],
    );

    const assignment = await this.prisma.freespin.create({
      data: {
        tenantId: data.tenantId,
        campaignId,
        playerId: data.playerId,
        spins: campaign.spins,
        betLevel: campaign.betLevel,
        status: FreespinStatus.PENDING_ACTIVATION,
        activationDeadline,
        payload: JSON.stringify({
          tenantId: data.tenantId,
          campaignId,
          source: 'PROMO_CODE',
          idempotencyKey: data.idempotencyKey,
        }),
        games: {
          create: gameIds.map((gameId) => ({ gameId })),
        },
      },
      include: assignmentInclude,
    });

    return enrichAssignment(assignment);
  }

  async getPlayerFreespins(
    playerId: string,
    tenantId: string,
    status?: FreespinStatus,
  ) {
    const assignments = await this.prisma.freespin.findMany({
      where: { playerId, tenantId, ...(status ? { status } : {}) },
      include: assignmentInclude,
      orderBy: { assignedAt: 'desc' },
    });
    const accessMap = await this.getGameAccessMap(
      assignments,
      playerId,
      tenantId,
    );
    return assignments.map((assignment) =>
      this.applyGameAccessMetadata(enrichAssignment(assignment), accessMap),
    );
  }

  async activatePlayerFreespin(
    assignmentId: string,
    playerId: string,
    tenantId: string,
  ) {
    const freespin = await this.prisma.freespin.findFirst({
      where: { id: assignmentId, playerId, tenantId },
      include: {
        campaign: { select: activationCampaignSelect },
        games: {
          select: {
            game: { include: { aggregator: true, producer: true } },
          },
        },
      },
    });

    if (!freespin) throw new NotFoundException('Freespin assignment not found');
    if (freespin.status === FreespinStatus.ISSUED) return freespin;
    if (freespin.status !== FreespinStatus.PENDING_ACTIVATION) {
      throw new BadRequestException('Freespin assignment cannot be activated');
    }
    if (!freespin.campaign)
      throw new BadRequestException('Freespin assignment has no campaign');

    const now = new Date();

    if (freespin.activationDeadline && freespin.activationDeadline <= now) {
      await this.prisma.freespin.update({
        where: { id: freespin.id },
        data: { status: FreespinStatus.EXPIRED },
      });
      throw new BadRequestException('Freespin activation deadline expired');
    }

    if (!freespin.campaign.isActive)
      throw new BadRequestException('Campaign is inactive');
    if (now < freespin.campaign.validFrom)
      throw new BadRequestException('Campaign is not active yet');

    if (now >= freespin.campaign.validTo) {
      await this.prisma.freespin.update({
        where: { id: freespin.id },
        data: { status: FreespinStatus.EXPIRED },
      });
      throw new BadRequestException('Campaign is expired');
    }

    await this.assertScheduleAvailableNow(
      freespin.campaign.availabilitySchedule,
      freespin.campaign.tenantId ?? tenantId,
    );

    const games = freespin.games.map((item) => item.game);
    if (!games.length)
      throw new BadRequestException('No games linked to freespin');

    await this.assertCampaignActivationWithinLimits(
      freespin.campaign.id,
      playerId,
      freespin.campaign,
    );

    const validUntil = this.minDate(
      addDays(now, freespin.campaign.expirationDays),
      freespin.campaign.validTo,
    );
    if (validUntil <= now)
      throw new BadRequestException('Freespin validity window is expired');

    const adapter = this.getAdapter(games);
    const player = await this.gamesService.assertPlayerCanLaunchGames({
      playerId,
      gameIds: games.map((game) => game.id),
      tenantId,
    });

    try {
      await adapter.issue({ ...freespin, validUntil }, player, games);
      const updated = await this.prisma.freespin.update({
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
            games: games.map((g) => g.externalId),
          }),
        },
        include: assignmentInclude,
      });
      return enrichAssignment(updated);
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
            game: { include: { aggregator: true, producer: true } },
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

    const adapter = this.getAdapter(games);
    await adapter.cancel(issueId, games[0].producerName);

    return this.prisma.freespin.update({
      where: { id: issueId },
      data: { status: FreespinStatus.CANCELED },
    });
  }

  async assignTriggeredCampaigns(event: any, triggerType: string) {
    const payload = event?.payload ?? {};
    const playerId =
      event?.playerId ?? event?.userId ?? payload.playerId ?? payload.userId;
    const tenantId = event?.tenantId ?? payload.tenantId;

    if (!playerId || !tenantId) {
      this.logger.warn(
        '[FREESPIN TRIGGER]: Missing playerId or tenantId. Skipping.',
      );
      return { assignedCount: 0, skippedCount: 0 };
    }

    const now = new Date();
    const campaigns = await this.prisma.freespinCampaign.findMany({
      where: {
        tenantId,
        isActive: true,
        validFrom: { lte: now },
        validTo: { gt: now },
      },
      select: campaignIssueSelect,
    });

    const triggerMatched = campaigns.filter((campaign) => {
      const metaTrigger = String(
        parseMeta(campaign.imageUrl).triggerType ?? 'MANUAL',
      ).toUpperCase();
      return metaTrigger === triggerType.toUpperCase();
    });

    const matchedCampaigns: typeof triggerMatched = [];
    const timezone = await this.tenantTimezoneService.getTimezone(tenantId);
    for (const campaign of triggerMatched) {
      const schedule = (campaign.availabilitySchedule ?? null) as AvailabilitySchedule | null;
      if (!schedule) {
        matchedCampaigns.push(campaign);
        continue;
      }
      const { available } = evaluateSchedule(schedule, now, timezone);
      if (available) matchedCampaigns.push(campaign);
    }

    if (!matchedCampaigns.length) {
      this.logger.debug(
        `[FREESPIN TRIGGER]: No campaigns found for trigger ${triggerType}.`,
      );
      return { assignedCount: 0, skippedCount: 0 };
    }

    let assignedCount = 0;
    let skippedCount = 0;

    for (const campaign of matchedCampaigns) {
      if (!campaign.games.length) {
        skippedCount++;
        this.logger.warn(
          `[FREESPIN TRIGGER]: Campaign ${campaign.id} has no games. Skipping.`,
        );
        continue;
      }

      const existing = await this.prisma.freespin.findFirst({
        where: { campaignId: campaign.id, playerId },
        select: { id: true },
      });

      if (existing) {
        skippedCount++;
        continue;
      }

      try {
        await this.assertCampaignClaimCapacity(
          this.prisma as unknown as FreespinClaimClient,
          campaign,
          [playerId],
        );

        await this.prisma.freespin.create({
          data: {
            tenantId,
            campaignId: campaign.id,
            playerId,
            spins: campaign.spins,
            betLevel: campaign.betLevel,
            status: FreespinStatus.PENDING_ACTIVATION,
            activationDeadline: addDays(now, campaign.activationDays),
            payload: JSON.stringify({
              tenantId,
              campaignId: campaign.id,
              triggerType,
            }),
            games: {
              create: campaign.games.map((game) => ({ gameId: game.gameId })),
            },
          },
        });
        assignedCount++;
      } catch (error) {
        if (error instanceof BadRequestException) {
          skippedCount++;
          this.logger.warn(
            `[FREESPIN TRIGGER]: Campaign ${campaign.id} reached claim limits. Skipping.`,
          );
          continue;
        }
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          skippedCount++;
          continue;
        }
        throw error;
      }
    }

    this.logger.log(
      `[FREESPIN TRIGGER]: ${triggerType} assigned=${assignedCount} skipped=${skippedCount} player=${playerId}`,
    );

    return { assignedCount, skippedCount };
  }

  private async getSupportedGames(gameIds: string[]) {
    const uniqueGameIds = this.unique(gameIds);
    if (!uniqueGameIds.length)
      throw new BadRequestException('At least one game is required');

    const games = await this.prisma.game.findMany({
      where: { id: { in: uniqueGameIds } },
      include: { aggregator: true, producer: true },
    });

    if (games.length !== uniqueGameIds.length) {
      throw new BadRequestException('One or more games were not found');
    }

    const unsupportedAggregator = games.find(
      (g) => g.aggregator.code !== 'softswiss',
    );
    if (unsupportedAggregator) {
      throw new BadRequestException(
        'Only SoftSwiss games support freespin issue',
      );
    }

    const unsupportedFreespins = games.find((g) => !g.hasFreespins);
    if (unsupportedFreespins) {
      throw new BadRequestException(
        'One or more games do not support freespins',
      );
    }

    const producerNames = new Set(games.map((g) => g.producerName));
    if (producerNames.size !== 1) {
      throw new BadRequestException(
        'All freespin games must belong to the same provider',
      );
    }

    return games;
  }

  private getAdapter(games: FreespinIssueGame[]) {
    const aggregatorName = games[0].aggregator.code;
    const adapter = this.adapters[aggregatorName];
    if (!adapter)
      throw new BadRequestException('Adapter not found for game aggregator');
    return adapter;
  }

  private parseDate(value: string, message: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new BadRequestException(message);
    return date;
  }

  private parseFutureDate(value: string, message: string) {
    const date = this.parseDate(value, message);
    if (date <= new Date()) throw new BadRequestException(message);
    return date;
  }

  private assertDateRange(validFrom: Date, validTo: Date) {
    if (validTo <= validFrom)
      throw new BadRequestException('validTo must be after validFrom');
  }

  private minDate(first: Date, second: Date) {
    return first <= second ? first : second;
  }

  private async getGameAccessMap(
    assignments: any[],
    playerId: string,
    tenantId: string,
  ): Promise<
    Map<
      string,
      { isBlocked: boolean; blockReason?: string; restrictionType?: string }
    >
  > {
    const gameIds = [
      ...new Set(
        assignments
          .flatMap((assignment) => [
            ...(assignment.games ?? []).map((item) => item.game?.id),
            ...(assignment.campaign?.games ?? []).map((item) => item.game?.id),
          ])
          .filter(Boolean),
      ),
    ];

    const entries: Array<
      readonly [
        string,
        { isBlocked: boolean; blockReason?: string; restrictionType?: string },
      ]
    > = await Promise.all(
      gameIds.map(
        async (
          gameId,
        ): Promise<
          readonly [
            string,
            {
              isBlocked: boolean;
              blockReason?: string;
              restrictionType?: string;
            },
          ]
        > => {
          try {
            const game = await this.gamesService.findById(
              gameId,
              tenantId,
              undefined,
              playerId,
            );
            return [
              gameId,
              {
                isBlocked: game.isBlocked === true,
                blockReason: game.blockReason,
                restrictionType: game.restrictionType,
              },
            ] as const;
          } catch {
            return [
              gameId,
              { isBlocked: true, blockReason: 'GAME_RESTRICTED' },
            ] as const;
          }
        },
      ),
    );

    return new Map(entries);
  }

  private applyGameAccessMetadata(
    assignment: any,
    accessMap: Map<
      string,
      { isBlocked: boolean; blockReason?: string; restrictionType?: string }
    >,
  ) {
    const apply = (game: any) => {
      if (!game?.id) return game;
      return { ...game, ...(accessMap.get(game.id) ?? {}) };
    };

    return {
      ...assignment,
      campaign: assignment.campaign
        ? {
            ...assignment.campaign,
            game: apply(assignment.campaign.game),
            games: assignment.campaign.games?.map((item) => ({
              ...item,
              game: apply(item.game),
            })),
          }
        : assignment.campaign,
      games: assignment.games?.map((item) => ({
        ...item,
        game: apply(item.game),
      })),
    };
  }

  private unique(values: string[]) {
    return [...new Set(values.filter(Boolean))];
  }

  private getErrorMessage(error: unknown): string {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const data = error.response?.data as
        | { code?: string; error?: string; message?: string | string[] }
        | undefined;

      const rawMessage = data?.message ?? data?.error ?? data?.code;
      const detail = Array.isArray(rawMessage)
        ? rawMessage.join(', ')
        : typeof rawMessage === 'string'
          ? rawMessage
          : data
            ? JSON.stringify(data)
            : undefined;

      const prefix = status ? `[HTTP ${status}]` : '[HTTP]';
      return detail ? `${prefix} ${detail}` : `${prefix} ${error.message}`;
    }
    return error instanceof Error ? error.message : 'Unknown error';
  }

  private async assertCampaignClaimCapacity(
    client: FreespinClaimClient,
    campaign: CampaignClaimLimits,
    playerIds: string[],
  ) {
    const uniquePlayerIds = this.unique(playerIds);
    if (!uniquePlayerIds.length) return;

    if (campaign.maxClaims !== null && campaign.maxClaims !== undefined) {
      const currentClaims = await client.freespin.count({
        where: {
          campaignId: campaign.id,
          status: { in: claimCountingStatuses },
        },
      });

      if (currentClaims + uniquePlayerIds.length > campaign.maxClaims) {
        throw new BadRequestException(
          'Freespin campaign reached the global claims limit',
        );
      }
    }

    if (
      campaign.maxClaimsPerPlayer !== null &&
      campaign.maxClaimsPerPlayer !== undefined
    ) {
      const playerClaims = await client.freespin.findMany({
        where: {
          campaignId: campaign.id,
          playerId: { in: uniquePlayerIds },
          status: { in: claimCountingStatuses },
        },
        select: { playerId: true },
      });

      const claimsByPlayer = playerClaims.reduce<Record<string, number>>(
        (acc, claim) => {
          acc[claim.playerId] = (acc[claim.playerId] ?? 0) + 1;
          return acc;
        },
        {},
      );

      const blockedPlayerId = uniquePlayerIds.find(
        (playerId) =>
          (claimsByPlayer[playerId] ?? 0) >= campaign.maxClaimsPerPlayer!,
      );
      if (blockedPlayerId) {
        throw new BadRequestException(
          'Freespin campaign reached the player claims limit',
        );
      }
    }
  }

  private async assertCampaignActivationWithinLimits(
    campaignId: string,
    playerId: string,
    campaign: CampaignClaimLimits,
  ) {
    if (campaign.maxClaims !== null && campaign.maxClaims !== undefined) {
      const currentClaims = await this.prisma.freespin.count({
        where: {
          campaignId,
          status: { in: claimCountingStatuses },
        },
      });

      if (currentClaims > campaign.maxClaims) {
        throw new BadRequestException(
          'Freespin campaign reached the global claims limit',
        );
      }
    }

    if (
      campaign.maxClaimsPerPlayer !== null &&
      campaign.maxClaimsPerPlayer !== undefined
    ) {
      const playerClaims = await this.prisma.freespin.count({
        where: {
          campaignId,
          playerId,
          status: { in: claimCountingStatuses },
        },
      });

      if (playerClaims > campaign.maxClaimsPerPlayer) {
        throw new BadRequestException(
          'Freespin campaign reached the player claims limit',
        );
      }
    }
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

  async listCampaignClaimants(campaignId: string) {
    const freespins = await this.prisma.freespin.findMany({
      where: { campaignId },
      select: { id: true, playerId: true, assignedAt: true, status: true },
      orderBy: { assignedAt: 'desc' },
    });
    return freespins.map((f) => ({
      assignmentId: f.id,
      playerId: f.playerId,
      claimedAt: f.assignedAt,
      status: f.status,
    }));
  }
}
