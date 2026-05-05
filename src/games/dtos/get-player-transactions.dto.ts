import { SessionTransactionType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class GetPlayerTransactionsDto {
  @IsOptional()
  @IsString()
  tenantId?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  dateFrom?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  dateTo?: Date;

  @IsOptional()
  @Transform(({ value }) => {
    const raw = Array.isArray(value)
      ? value
      : typeof value === 'string'
        ? value.split(',')
        : [];

    const normalized = raw
      .map((item) => item.trim().toUpperCase())
      .filter((item) =>
        Object.values(SessionTransactionType).includes(
          item as SessionTransactionType,
        ),
      ) as SessionTransactionType[];

    return normalized.length > 0 ? normalized : undefined;
  })
  @IsEnum(SessionTransactionType, { each: true })
  types?: SessionTransactionType[];

  @IsOptional()
  @IsUUID()
  gameId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  page = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  limit = 10;
}
