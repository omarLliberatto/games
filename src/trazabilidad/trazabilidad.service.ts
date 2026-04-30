import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { sanitizeAuditData } from 'src/audit/audit-sanitizer.util';

interface ListParams {
  page: number;
  limit: number;
  search?: string;
  dateFrom?: Date;
  dateTo?: Date;
  dmlTypes?: string[];
  tableNames?: string[];
}

@Injectable()
export class TrazabilidadService {
  private readonly logger = new Logger(TrazabilidadService.name);
  private readonly MAX_LIMIT = 100;

  constructor(private readonly prisma: PrismaService) {}

  async list(params: ListParams) {
    const safePage = params.page > 0 ? params.page : 1;
    const safeLimit =
      params.limit > 0 ? Math.min(params.limit, this.MAX_LIMIT) : 20;
    const skip = (safePage - 1) * safeLimit;

    const where = this.buildWhere(params);

    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { dmlTimestamp: 'desc' },
        skip,
        take: safeLimit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    const data = rows.map((row) => ({
      id: row.id,
      table_name: row.tableName,
      record_id: row.recordId,
      old_data: sanitizeAuditData(row.oldData),
      new_data: sanitizeAuditData(row.newData),
      dml_type: row.dmlType,
      dml_timestamp: row.dmlTimestamp.toISOString(),
      user_context: row.userContext,
      reason: row.reason,
    }));

    return { data, total, page: safePage, limit: safeLimit };
  }

  private buildWhere(params: ListParams): Prisma.AuditLogWhereInput {
    const andFilters: Prisma.AuditLogWhereInput[] = [];

    if (params.dateFrom || params.dateTo) {
      andFilters.push({
        dmlTimestamp: {
          ...(params.dateFrom ? { gte: params.dateFrom } : {}),
          ...(params.dateTo ? { lte: params.dateTo } : {}),
        },
      });
    }

    if (params.dmlTypes && params.dmlTypes.length > 0) {
      andFilters.push({ dmlType: { in: params.dmlTypes } });
    }

    if (params.tableNames && params.tableNames.length > 0) {
      andFilters.push({ tableName: { in: params.tableNames } });
    }

    if (params.search) {
      andFilters.push({
        OR: [
          { tableName: { contains: params.search, mode: 'insensitive' } },
          { userContext: { contains: params.search, mode: 'insensitive' } },
          { dmlType: { contains: params.search, mode: 'insensitive' } },
          { recordId: { contains: params.search, mode: 'insensitive' } },
          { reason: { contains: params.search, mode: 'insensitive' } },
        ],
      });
    }

    if (andFilters.length === 0) return {};
    if (andFilters.length === 1) return andFilters[0];
    return { AND: andFilters };
  }
}
