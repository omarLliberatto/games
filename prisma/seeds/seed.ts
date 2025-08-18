import { PrismaClient } from '@prisma/client';
import { seedPlayers } from './players.seed';

const prisma = new PrismaClient();

async function main() {
  await seedPlayers(prisma);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
