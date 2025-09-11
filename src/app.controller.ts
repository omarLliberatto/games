import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '@db/prisma/prisma.service';
import { JwtGuard } from './auth/guards/jwt-auth.guard';
import { ApiBearerAuth, ApiExcludeController } from '@nestjs/swagger';

@Controller()
@UseGuards(JwtGuard)
@ApiBearerAuth('access-token')
@ApiExcludeController()
export class AppController {
  constructor(private prisma: PrismaService) {}
  @Get('logs')
  async getLogs(
    @Query() query: { page?: number; count?: number; path?: string },
  ) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const count = 10;
    const skip = (page - 1) * count;

    const where: Prisma.SoftswissLogWhereInput = {
      NOT: {
        url: '/api/v1/logs',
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
