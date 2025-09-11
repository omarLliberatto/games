import { PaginationQueryDto } from '@common/dtos/pagination.dto';
import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class PaginatedGamesDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @ApiProperty({
    required: false,
    example: 'GAME_TITLE, GAME_THEME',
  })
  search: string;
}
