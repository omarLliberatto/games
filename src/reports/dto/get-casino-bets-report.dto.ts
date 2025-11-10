import { Type } from "class-transformer";
import {
  IsDate,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from "class-validator";

export class GetCasinoBetsReportDto {
@IsOptional()
  @IsString()
  tenantId?: string;
  
  @IsOptional()
  @IsString()
  playerId?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsDate()
  @Type(() => Date)
  dateFrom: Date;

  @IsDate()
  @Type(() => Date)
  dateTo: Date;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  page: number = 1;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  limit: number = 10;
}