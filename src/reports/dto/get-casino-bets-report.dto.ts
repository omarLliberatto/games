import { Type, Transform } from "class-transformer";
import {
  IsDate,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from "class-validator";

export class GetCasinoBetsReportDto {
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === "string" ? [value] : (value as string[]),
  )
  @IsString({ each: true })
  tenantId?: string[];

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