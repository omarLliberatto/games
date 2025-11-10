import { Injectable } from '@nestjs/common';

const MockPlayer = {
  id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  username: 'stg@orbitalsolutions.dev',
  fullName: 'Orbital Gamer', // <-- CORREGIDO: de 'fullname' a 'fullName'
  firstname: 'Orbital',
  lastname: 'Gamer',
  nickname: 'Orbital-Gamer',
  country: 'EE',
  balance: 1000,
  currency: 'USD',
  createdAt: new Date('2025-09-04T07:33:49.920Z'),
  updatedAt: new Date('2025-09-05T23:24:27.777Z'),
  date_of_birth: '2003-09-04T07:33:49.920Z', // <-- CORREGIDO: de new Date() a string
  registered_at: '2025-09-04T07:33:49.920Z',
};

@Injectable()
export class MockPlayersService {
  getById(playerId: string) {
    return {
      ...MockPlayer,
      balance: Number(MockPlayer.balance.toFixed(12)),
    };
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
