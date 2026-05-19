import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class UpdateFreespinCampaignStatusDto {
  @ApiProperty()
  @IsBoolean()
  isActive: boolean;
}
