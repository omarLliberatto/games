export interface RestrictedGame {
  id: string;
  playerId: string;
  gameId: string;
  tenantId: string;
  reason: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  game: {
    id: string;
    title: string;
    producer: {
      name: string;
    };
  };
}

export interface RestrictedProducer {
  id: string;
  playerId: string;
  producerId: string;
  tenantId: string;
  reason: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  producer: {
    id: string;
    name: string;
  };
}
