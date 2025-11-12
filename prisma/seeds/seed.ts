import {
  PrismaClient,
  GameCategory,
  ClientType,
  SessionTransactionType,
  TransactionStatus,
} from "@prisma/client";

const prisma = new PrismaClient();

const MOCK_TENANT_ID = "bbf5a67-0db7-4e25-b893-4546f64efadb";
const MOCK_PLAYER_ID = "player-test-001";
const MOCK_SESSION_ID = "11111111-1111-1111-1111-111111111111";

async function main() {
  console.log(`--- Empezando seeder de providers ---`);

  const softswiss = await prisma.gameAggregator.upsert({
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
  console.log(`Provider 'Softswiss' (ID: ${softswiss.id}) procesado.`);

  const pragmatic = await prisma.gameProducer.upsert({
    where: { name: "Pragmatic Play" },
    update: { thumbnails: {} },
    create: {
      name: "Pragmatic Play",
      thumbnails: {},
      active: true,
      aggregatorId: softswiss.id,
      costCommission: 10,
    },
  });
  console.log(`Producer 'Pragmatic' (ID: ${pragmatic.id}) procesado.`);

  const sweetBonanza = await prisma.game.upsert({
    where: {
      aggregatorId_externalId: {
        aggregatorId: softswiss.id,
        externalId: "vs20fruitsw",
      },
    },
    update: {},
    create: {
      externalId: "vs20fruitsw",
      codeName: "vs20fruitsw",
      producerName: pragmatic.name,
      aggregatorId: softswiss.id,
      producerId: pragmatic.id,
      title: "Sweet Bonanza",
      category: GameCategory.slots,
      theme: "fruits",
      devices: ["desktop", "mobile"],
      live: false,
      payout: 96.5,
      hasFreespins: true,
      hasJackpot: false,
      active: true,
      thumbnails: {},
    },
  });
  console.log(`Game 'Sweet Bonanza' (ID: ${sweetBonanza.id}) procesado.`);

  const gameSession = await prisma.playerGameSession.upsert({
    where: { id: MOCK_SESSION_ID },
    update: {
      gameId: sweetBonanza.id,
      tenantId: MOCK_TENANT_ID,
      playerId: MOCK_PLAYER_ID,
    },
    create: {
      id: MOCK_SESSION_ID,
      playerIp: "127.0.0.1",
      playerCountry: 'PY',
      clientType: ClientType.desktop,
      gameId: sweetBonanza.id,
      tenantId: MOCK_TENANT_ID,
      playerId: MOCK_PLAYER_ID,
    },
  });
  console.log(`PlayerGameSession (ID: ${gameSession.id}) procesada.`);

  console.log(`--- Limpiando transacciones de seed anteriores ---`);
  await prisma.gameSessionTransaction.deleteMany({
    where: {
      sessionId: MOCK_SESSION_ID,
    },
  });
  console.log(`Limpieza finalizada.`);

  console.log(`--- Creando transacciones para los últimos 7 días ---`);
  for (let i = 0; i < 7; i++) {
    const txDate = new Date();
    txDate.setDate(txDate.getDate() - i);
    txDate.setHours(14, 30, 0, 0);

    const roundId = `seed-round-${i}`;
    const betAmount = Math.floor(Math.random() * 500) + 10;
    const winAmount = i % 2 === 0 ? 0 : betAmount * 2;
    const balanceStart = 2000;

    const betTx = await prisma.gameSessionTransaction.create({
      data: {
        playerIp: '127.0.0.1',
        playerCountry: 'PY',
        roundId: roundId,
        externalId: `seed-bet-${i}`,
        currency: "ARS",
        betAmount: betAmount,
        winAmount: 0,
        balanceBefore: balanceStart,
        balanceAfter: balanceStart - betAmount,
        type: SessionTransactionType.BET,
        status: TransactionStatus.OK,
        roundFinished: false,
        sessionId: gameSession.id,
        createdAt: txDate,
        updatedAt: txDate,
      },
    });

    const winDate = new Date(txDate.getTime() + 3000);
    const winTx = await prisma.gameSessionTransaction.create({
      data: {
        roundId: roundId,
        playerIp: '127.0.0.1',
        playerCountry: 'PYG',
        externalId: `seed-win-${i}`,
        currency: "ARS",
        betAmount: 0,
        winAmount: winAmount,
        balanceBefore: balanceStart - betAmount,
        balanceAfter: balanceStart - betAmount + winAmount,
        type: SessionTransactionType.WIN,
        status: TransactionStatus.OK,
        roundFinished: true,
        sessionId: gameSession.id,
        createdAt: winDate,
        updatedAt: winDate,
      },
    });

    console.log(
      `Día ${i} (Fecha: ${txDate.toISOString()}): Creadas BET (ID: ${betTx.id}) y WIN (ID: ${winTx.id})`,
    );
  }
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
