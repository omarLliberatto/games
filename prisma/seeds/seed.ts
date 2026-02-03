import {
  PrismaClient,
} from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log(`--- Empezando seeder de providers ---`);

  await prisma.gameAggregator.upsert({
    where: {
      code: "softswiss",
    },
    update: {
      name: "Softswiss",
    },
    create: {
      name: "Softswiss",
      code: "softswiss",
    },
  });
}

main()
  .then(async () => {
    console.log(`--- Seeder finalizado ---`);
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
