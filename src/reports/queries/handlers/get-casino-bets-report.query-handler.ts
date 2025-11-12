import { IQueryHandler, QueryHandler } from "@nestjs/cqrs";
import { TransactionStatus, Prisma } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { GetCasinoBetsReportQuery } from "../impl/get-casino-bets-report.query";

@QueryHandler(GetCasinoBetsReportQuery)
export class GetCasinoBetsReportQueryHandler
  implements IQueryHandler<GetCasinoBetsReportQuery>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: GetCasinoBetsReportQuery) {
    const {
      page,
      limit,
      tenantId,
      playerId,
      status,
      dateFrom,
      dateTo,
    } = query.filters;

    const sessionWhere: Prisma.PlayerGameSessionWhereInput = {};

    if (tenantId && tenantId.length > 0) {
      sessionWhere.tenantId = { in: tenantId };
    }

    if (playerId) {
      sessionWhere.playerId = playerId;
    }

    const where: Prisma.GameSessionTransactionWhereInput = {
      createdAt: {
        gte: dateFrom,
        lte: dateTo,
      },
    };

    if (Object.keys(sessionWhere).length > 0) {
      where.session = sessionWhere;
    }

    if (status) {
      where.status = status as TransactionStatus;
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.gameSessionTransaction.findMany({
        where,
        include: {
          session: {
            include: {
              game: {
                include: {
                  producer: true,
                },
              },
            },
          },
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: {
          createdAt: "desc",
        },
      }),
      this.prisma.gameSessionTransaction.count({ where }),
    ]);

    const formattedData = data.map((tx) => ({
      id: tx.id,
      roundId: tx.roundId,
      status: tx.status,
      date: tx.createdAt,
      playerId: tx.session.playerId,
      betAmount: tx.betAmount,
      winAmount: tx.winAmount,
      currency: tx.currency,
      device: tx.session.clientType,
      tenantId: tx.session.tenantId,
      productName: tx.session.game.title,
      providerName: tx.session.game.producer.name,
    }));

    return {
      data: formattedData,
      total,
      page,
      limit,
    };
  }
}