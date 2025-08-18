import { PrismaClient } from '@prisma/client';

export async function seedPlayers(prisma: PrismaClient) {
  return prisma.player
    .upsert({
      where: { username: 'orbital@gamer.dev' },
      update: {},
      create: {
        fullName: 'Orbital Gamer',
        username: 'orbital@gamer.dev',
        country: 'EE',
        currency: 'USD',
        balance: 100,
      },
    })
    .then(() => {
      console.log('- Players seed created successfully');
    });
}
