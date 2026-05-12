import { IsUUID, IsNotEmpty } from 'class-validator';

export class CreatePlayerFavoriteGameDto {
  @IsUUID()
  @IsNotEmpty()
  gameId: string;
}

export type CreatePlayerFavoriteGameInput = CreatePlayerFavoriteGameDto & {
  playerId: string;
};
