import { IsString, IsUUID, IsOptional, IsNotEmpty } from 'class-validator';

export class CreatePlayerGameRestrictionDto {
  @IsUUID()
  @IsNotEmpty()
  playerId: string;

  @IsUUID()
  @IsNotEmpty()
  gameId: string;

  @IsUUID() // validacion que generalmente da error OMAR
  @IsNotEmpty()
  tenantId: string;

  @IsString()
  @IsOptional()
  reason?: string;
}