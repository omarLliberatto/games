import { Injectable } from '@nestjs/common';
import { PrismaService } from '@db/prisma/prisma.service';
import { GetProducersListDto } from './dtos/get-producers-list.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class ProducersRepository {
  constructor(private prisma: PrismaService) { }

  async getAll(params: GetProducersListDto, tenantId?: string) {
    const where: Prisma.GameProducerWhereInput = {};
    const countWhere: Prisma.GameWhereInput = {};

    if (tenantId) {
      const excludedProducers = await this.prisma.producerExclusion.findMany({
        select: { producerId: true },
        where: { tenantId }
      })

      const producerIds = excludedProducers.map((producer) => producer.producerId)
      where.id = { notIn: producerIds }
    }


    if (params.search)
      where.name = { contains: params.search, mode: 'insensitive' };

    if (typeof params.live === 'boolean') {
      where.games = { some: { live: params.live } };
      countWhere.live = params.live;
    }

    return this.prisma.gameProducer.findMany({
      where,
      include: {
        _count: {
          select: {
            games: {
              where: countWhere,
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async getById(id: string) {
    return this.prisma.gameProducer.findUnique({
      where: { id },
    });
  }

  async getByIds(ids: string[]) {
    return this.prisma.gameProducer.findMany({
      where: {
        id: { in: ids },
      },
    });
  }
}
