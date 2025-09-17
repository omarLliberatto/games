import { ApiProperty } from '@nestjs/swagger';

export class CategoriesListResponse {
  @ApiProperty() category: string;
  @ApiProperty() count: number;
}
