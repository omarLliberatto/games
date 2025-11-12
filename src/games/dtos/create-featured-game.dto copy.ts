import { IsUUID, IsNotEmpty } from 'class-validator';

export class CreateFeaturedGameDto {
  @IsUUID()
  @IsNotEmpty()
  tenantId: string;

  @IsUUID()
  @IsNotEmpty()
  gameId: string;
}
