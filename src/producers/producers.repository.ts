import { Injectable } from '@nestjs/common';
import { PrismaService } from '@db/prisma/prisma.service';
import { GetProducersListDto } from './dtos/get-producers-list.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class ProducersRepository {
  constructor(private prisma: PrismaService) {}

  async getAll(params: GetProducersListDto) {
    const where: Prisma.ProducerWhereInput = {};

    if (params.search)
      where.name = { contains: params.search, mode: 'insensitive' };

    return this.prisma.producer.findMany({
      where,
      include: {
        _count: {
          select: {
            games: true,
          },
        },
      },
      orderBy: { name: 'asc' },
    });
  }
}
