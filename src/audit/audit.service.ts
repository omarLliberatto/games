import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { sanitizeAuditData } from './audit-sanitizer.util';

export interface SignificantEventPayload {
  tableName: string;
  recordId: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE' | 'CREATE' | 'MANUAL_ADJUSTMENT';
  userId: string;
  reason: string;
  ipAddress?: string | null;
  oldData?: any;
  newData?: any;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async logSignificantEvent(payload: SignificantEventPayload): Promise<void> {
    try {
      const auditMetadata =
        payload.ipAddress && payload.ipAddress.trim().length > 0
          ? { ipAddress: payload.ipAddress }
          : null;

      const normalizedOldData =
        payload.oldData && typeof payload.oldData === 'object'
          ? {
              ...payload.oldData,
              ...(auditMetadata ? { _audit: auditMetadata } : {}),
            }
          : payload.oldData;

      const normalizedNewData =
        payload.newData && typeof payload.newData === 'object'
          ? {
              ...payload.newData,
              ...(auditMetadata ? { _audit: auditMetadata } : {}),
            }
          : auditMetadata
            ? { _audit: auditMetadata }
            : payload.newData;
      const sanitizedOldData = sanitizeAuditData(normalizedOldData);
      const sanitizedNewData = sanitizeAuditData(normalizedNewData);

      await this.prisma.auditLog.create({
        data: {
          tableName: payload.tableName,
          recordId: payload.recordId,
          dmlType: payload.action,
          userContext: payload.userId,
          reason: payload.reason,
          oldData: sanitizedOldData ?? Prisma.JsonNull,
          newData: sanitizedNewData ?? Prisma.JsonNull,
          dmlTimestamp: new Date(),
        },
      });
    } catch (error) {
      this.logger.error(
        `FALLO DE AUDITORÍA: No se pudo registrar evento para ${payload.tableName}:${payload.recordId}`,
        error,
      );
    }
  }
}
