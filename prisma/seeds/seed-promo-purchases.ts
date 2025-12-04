import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log(
    '💰 Generando datos de prueba para PromoTransactions (GLI punto l)...\n',
  );

  // 1. Obtener un juego activo
  const game = await prisma.game.findFirst({
    where: { active: true },
    include: { aggregator: true },
  });

  if (!game) {
    throw new Error('No hay juegos activos en la base de datos');
  }

  console.log(`✓ Juego seleccionado: ${game.title} (${game.codeName})`);

  // 2. Generar compras de features para los últimos 3 días
  const today = new Date();
  let totalPurchases = 0;

  for (let dayOffset = 0; dayOffset < 3; dayOffset++) {
    const targetDate = new Date(today);
    targetDate.setDate(today.getDate() - dayOffset);
    targetDate.setHours(14, 0, 0, 0); // 2 PM

    console.log(
      `\n📅 Generando compras para: ${targetDate.toISOString().split('T')[0]}`,
    );

    // Generar entre 3-8 compras de features por día
    const numPurchases = 3 + Math.floor(Math.random() * 6);

    for (let i = 0; i < numPurchases; i++) {
      const purchaseDate = new Date(targetDate);
      purchaseDate.setMinutes(purchaseDate.getMinutes() + i * 10);

      // Tipos de compras: Bonus Buy ($50-$200)
      const purchaseAmount = 50 + Math.random() * 150;
      const currencies = ['USD', 'EUR', 'BRL'];
      const currency = currencies[i % currencies.length];

      await prisma.promoTransaction.create({
        data: {
          tenantId: '8d5881d4-c0ca-400a-ae0b-c250517deebe',
          playerId: `player-${Math.floor(Math.random() * 1000)}`,
          aggregatorId: game.aggregatorId,
          gameId: game.id, // ← GLI punto (l): vincular compra con juego
          externalId: `promo-${game.id}-${dayOffset}-${i}-${Date.now()}`,
          type: 'PRIZE', // Tipo PRIZE para compras de features
          status: 'OK',
          currency: currency,
          amount: purchaseAmount,
          prizeDetails: 'Bonus Buy - Free Spins Feature Purchase',
          eventType: 'FeaturePurchase',
          balanceBefore: 1000,
          balanceAfter: 1000 - purchaseAmount,
          processedAt: purchaseDate,
          updatedAt: purchaseDate,
          details: {
            featureType: 'free_spins',
            multiplier: Math.floor(Math.random() * 5) + 1,
          },
        },
      });

      totalPurchases++;
    }

    console.log(`   ✓ ${numPurchases} compras de features creadas`);
  }

  console.log(
    '\n✅ Datos de prueba de PromoTransactions generados exitosamente!',
  );
  console.log(`\n📊 Resumen:`);
  console.log(`   - Total compras: ${totalPurchases}`);
  console.log(`   - Juego: ${game.codeName}`);
  console.log(`   - Tipo: Bonus Buy / Feature Purchase`);
  console.log(`\n💡 Ahora ejecuta:`);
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
