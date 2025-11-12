import { IsUUID, IsNotEmpty } from 'class-validator';

export class CreatePlayerFavoriteGameDto {
  @IsUUID()
  @IsNotEmpty()
  playerId: string;

  @IsUUID()
  @IsNotEmpty()
  gameId: string;
}
