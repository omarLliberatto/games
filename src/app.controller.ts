import { Controller, Get } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '@db/prisma/prisma.service';
import { SoftswissAdapter } from './sync/adapters/softswiss.adapter';

@Controller()
export class AppController {
  constructor(
    private adapter: SoftswissAdapter,
    private prisma: PrismaService,
  ) {}

  @Get('soft-sync')
  async softSync() {
    return this.adapter.fetchAndTransformGames();
  }

  @Get('logs')
  async getLogs(query: { page?: number; count?: number; path?: string }) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const count = query.count && query.count > 0 ? query.count : 10;
    const skip = (page - 1) * count;

    const where: Prisma.SoftswissLogWhereInput = {
      NOT: {
        url: '/api/v1/softswiss/logs',
      },
    };

    if (query.path) {
      where.url = {
        contains: query.path,
        mode: 'insensitive',
      };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.softswissLog.findMany({
        where,
        skip,
        take: count,
        orderBy: { date: 'desc' },
      }),
      this.prisma.softswissLog.count({ where }),
    ]);

    return {
      page,
      count,
      total,
      totalPages: Math.ceil(total / count),
      items,
    };
  }
}
