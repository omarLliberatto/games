import { IsString, IsUUID, IsOptional, IsNotEmpty } from "class-validator";

export class AddGameExclusionDto {
  @IsString()
  @IsNotEmpty()
  tenantId: string;
  
  @IsUUID()
  @IsNotEmpty()
  gameId: string;

  @IsString()
  @IsOptional()
  reason?: string;
}