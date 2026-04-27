import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsDate,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class GetPlayersTransactionsSummaryDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('all', { each: true })
  playerIds: string[];

  @Type(() => Date)
  @IsDate()
  dateFrom: Date;

  @Type(() => Date)
  @IsDate()
  dateTo: Date;

  @IsOptional()
  @IsString()
  currency?: string;
}
