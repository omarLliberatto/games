import { IsString, IsUUID, IsOptional, IsNotEmpty } from 'class-validator';

export class CreatePlayerProducerRestrictionDto {
  @IsUUID()
  @IsNotEmpty()
  playerId: string;

  @IsUUID()
  @IsNotEmpty()
  producerId: string;

  @IsUUID()
  @IsNotEmpty()
  tenantId: string;

  @IsString()
  @IsOptional()
  reason?: string;
}