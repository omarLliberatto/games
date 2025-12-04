import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🎲 Generando datos de prueba para reportes GLI...\n');

  // 1. Obtener un juego activo al azar
  const game = await prisma.game.findFirst({
    where: { active: true },
    select: { id: true, codeName: true, title: true },
  });

  if (!game) {
    throw new Error('No hay juegos activos en la base de datos');
  }

  console.log(`✓ Juego seleccionado: ${game.title} (${game.codeName})`);

  // 2. Generar datos para los últimos 3 días
  const currencies = ['USD', 'EUR', 'BRL'];
  const today = new Date();
  let totalSessions = 0;
  let totalTransactions = 0;

  for (let dayOffset = 0; dayOffset < 3; dayOffset++) {
    const targetDate = new Date(today);
    targetDate.setDate(today.getDate() - dayOffset);
    targetDate.setHours(12, 0, 0, 0); // Mediodía

    console.log(
      `\n📅 Generando datos para: ${targetDate.toISOString().split('T')[0]}`,
    );

    // 3. Generar 10 sesiones para este día
    for (let sessionNum = 1; sessionNum <= 10; sessionNum++) {
      const sessionDate = new Date(targetDate);
      sessionDate.setMinutes(sessionDate.getMinutes() + sessionNum * 5); // Espaciar sesiones

      const currency = currencies[sessionNum % currencies.length];

      // Crear sesión de juego
      const session = await prisma.playerGameSession.create({
        data: {
          gameId: game.id,
          tenantId: '8d5881d4-c0ca-400a-ae0b-c250517deebe',
          playerId: `player-${Math.floor(Math.random() * 1000)}`,
          playerIp: '192.168.1.' + Math.floor(Math.random() * 255),
          playerCountry: 'US',
          clientType: 'desktop',
          createdAt: sessionDate,
        },
      });

      totalSessions++;

      // 4. Generar entre 3-8 transacciones por sesión
      const numTransactions = 3 + Math.floor(Math.random() * 6);
      let balance = 1000.0;

      for (let txNum = 0; txNum < numTransactions; txNum++) {
        const txDate = new Date(sessionDate);
        txDate.setSeconds(txDate.getSeconds() + txNum * 30);

        const betAmount = 10 + Math.random() * 40; // $10-$50

        // 70% cash puro, 30% con parte de bonus
        const hasBonus = Math.random() > 0.7;
        const betAmountCash = hasBonus ? betAmount * 0.7 : betAmount;
        const betAmountPromo = hasBonus ? betAmount * 0.3 : 0;

        const winAmount =
          Math.random() > 0.4 ? betAmount * (0.5 + Math.random() * 1.5) : 0; // 60% de ganar

        // 2% de probabilidad de jackpot si gana
        const isJackpot = winAmount > 0 && Math.random() > 0.98;
        const jackpotAmount = isJackpot ? 500 + Math.random() * 1500 : 0; // $500-$2000

        // BET transaction
        const betTx = await prisma.gameSessionTransaction.create({
          data: {
            sessionId: session.id,
            roundId: `round-${session.id}-${txNum}`,
            externalId: `ext-${session.id}-${txNum}-bet`,
            playerIp: session.playerIp,
            playerCountry: session.playerCountry,
            currency: currency,
            betAmount: betAmount,
            betAmountCash: betAmountCash,
            betAmountPromo: betAmountPromo,
            winAmount: 0,
            winAmountCash: 0,
            winAmountPromo: 0,
            balanceBefore: balance,
            balanceAfter: balance - betAmount,
            type: 'BET',
            status: 'OK',
            roundFinished: false,
            isJackpot: false,
            jackpotAmount: 0,
            createdAt: txDate,
            updatedAt: txDate,
          },
        });

        balance -= betAmount;
        totalTransactions++;

        // WIN transaction (si gana)
        if (winAmount > 0) {
          const winDate = new Date(txDate);
          winDate.setSeconds(winDate.getSeconds() + 2);

          // Distribuir ganancia en cash/promo según la apuesta
          const winAmountCash = hasBonus ? winAmount * 0.7 : winAmount;
          const winAmountPromo = hasBonus ? winAmount * 0.3 : 0;

          const totalWin = isJackpot ? winAmount + jackpotAmount : winAmount;

          await prisma.gameSessionTransaction.create({
            data: {
              sessionId: session.id,
              roundId: `round-${session.id}-${txNum}`,
              externalId: `ext-${session.id}-${txNum}-win`,
              playerIp: session.playerIp,
              playerCountry: session.playerCountry,
              currency: currency,
              betAmount: 0,
              betAmountCash: 0,
              betAmountPromo: 0,
              winAmount: totalWin,
              winAmountCash: winAmountCash,
              winAmountPromo: winAmountPromo,
              isJackpot: isJackpot,
              jackpotAmount: jackpotAmount,
              balanceBefore: balance,
              balanceAfter: balance + totalWin,
              type: 'WIN',
              status: 'OK',
              roundFinished: true,
              createdAt: winDate,
              updatedAt: winDate,
            },
          });

          balance += totalWin;
          totalTransactions++;
        }
      }
    }

    console.log(`   ✓ ${totalSessions} sesiones creadas`);
    console.log(`   ✓ ${totalTransactions} transacciones creadas`);
  }

  console.log('\n✅ Datos de prueba generados exitosamente!');
  console.log(`\n📊 Resumen:`);
  console.log(`   - Sesiones totales: ${totalSessions}`);
  console.log(`   - Transacciones totales: ${totalTransactions}`);
  console.log(`   - Juego usado: ${game.codeName}`);
  console.log(`   - Currencies: ${currencies.join(', ')}`);
  console.log(`\n💡 Ahora puedes ejecutar:`);
  console.log(
    `   curl -X POST "http://localhost:3004/api/v1/gli-reports/generate-yesterday"`,
  );
}

main()
  .catch((e) => {
    console.error('❌ Error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
