import { IsString, IsUUID, IsOptional, IsNotEmpty } from "class-validator";

export class AddProducerExclusionDto {
  @IsString()
  @IsNotEmpty()
  tenantId: string;
  
  @IsUUID()
  @IsNotEmpty()
  producerId: string;

  @IsString()
  @IsOptional()
  reason?: string;
}