import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID } from 'class-validator';

export class InternalAssignFreespinCampaignDto {
  @ApiProperty()
  @IsUUID()
  tenantId: string;

  @ApiProperty()
  @IsUUID()
  playerId: string;

  @ApiProperty()
  @IsString()
  idempotencyKey: string;
}
