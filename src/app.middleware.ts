import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { PrismaService } from '@db/prisma/prisma.service';

@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  constructor(private readonly prisma: PrismaService) {}

  async use(req: Request, res: Response, next: NextFunction) {
    const urlWithoutQuery = req.originalUrl.split('?')[0];

    try {
      await this.prisma.softswissLog.create({
        data: {
          url: urlWithoutQuery,
          method: req.method,
          requestBody: req.body ? { body: req.body } : {},
          queryParams: req.query ? { query: req.query } : {},
          requestHeaders: req.headers ? { headers: req.headers } : {},
        },
      });
    } catch (error) {
      Logger.error('Error saving request log:', error);
    }

    next();
  }
}
