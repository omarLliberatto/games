import { Injectable } from '@nestjs/common';

const MockPlayer = {
  id: 'aede5976-085b-48b6-bbe6-2fcdcba26141',
  username: 'orbital@gamer.dev',
  fullName: 'Orbital Gamer',
  nickname: 'Orbital-Gamer',
  country: 'EE',
  balance: 1000,
  currency: 'ARS',
  createdAt: new Date('2025-09-04T07:33:49.920Z'),
  updatedAt: new Date('2025-09-05T23:24:27.777Z'),
  date_of_birth: '2025-09-04T07:33:49.920Z',
  registered_at: '2025-09-04T07:33:49.920Z',
};

@Injectable()
export class MockPlayersService {
  getById(playerId: string) {
    return MockPlayer;
  }

  getBalance(playerId: string) {
    return {
      balance: Number(MockPlayer.balance.toFixed(12)),
    };
  }

  addAmountToBalance(playerId: string, amount: number) {
    MockPlayer.balance = MockPlayer.balance + amount;
    return {
      balance: Number(MockPlayer.balance.toFixed(12)),
    };
  }

  substractAmountToBalance(playerId: string, amount: number) {
    MockPlayer.balance = MockPlayer.balance - amount;
    if (MockPlayer.balance < 0) MockPlayer.balance = 0;

    return {
      balance: Number(MockPlayer.balance.toFixed(12)),
    };
  }
}
