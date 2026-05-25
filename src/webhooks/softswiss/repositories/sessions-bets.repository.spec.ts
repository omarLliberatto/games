import { SessionTransactionType } from '@prisma/client';

import { SessionsBetsRepository } from './sessions-bets.repository';

describe('SessionsBetsRepository cash/promo amount mapping', () => {
  const createRepository = () =>
    new SessionsBetsRepository(
      {} as never,
      {} as never,
      {} as never,
    ) as never as {
      resolveCashPromoAmounts(
        type: SessionTransactionType,
        amount: string,
        walletType?: string | null,
      ): {
        betAmountCash: string;
        betAmountPromo: string;
        winAmountCash: string;
        winAmountPromo: string;
      };
    };

  it('maps BET from real wallet to cash bet amount', () => {
    expect(
      createRepository().resolveCashPromoAmounts(
        SessionTransactionType.BET,
        '10',
        'REAL',
      ),
    ).toEqual({
      betAmountCash: '10',
      betAmountPromo: '0',
      winAmountCash: '0',
      winAmountPromo: '0',
    });
  });

  it('maps BET from bonus wallet to promo bet amount', () => {
    expect(
      createRepository().resolveCashPromoAmounts(
        SessionTransactionType.BET,
        '10',
        'BONUS',
      ),
    ).toEqual({
      betAmountCash: '0',
      betAmountPromo: '10',
      winAmountCash: '0',
      winAmountPromo: '0',
    });
  });

  it('maps WIN from real wallet to cash win amount', () => {
    expect(
      createRepository().resolveCashPromoAmounts(
        SessionTransactionType.WIN,
        '7',
        'REAL_USED',
      ),
    ).toEqual({
      betAmountCash: '0',
      betAmountPromo: '0',
      winAmountCash: '7',
      winAmountPromo: '0',
    });
  });

  it('maps WIN from bonus wallet to promo win amount', () => {
    expect(
      createRepository().resolveCashPromoAmounts(
        SessionTransactionType.WIN,
        '7',
        'BONUS',
      ),
    ).toEqual({
      betAmountCash: '0',
      betAmountPromo: '0',
      winAmountCash: '0',
      winAmountPromo: '7',
    });
  });

  it.each([undefined, null, 'PROMO', 'CASHIER'])(
    'leaves both cash and promo at 0 when walletType is unknown (%p)',
    (walletType) => {
      // Conservative policy: an unknown wallet type must not inflate GGR real,
      // so the row stays out of the cash/promo split until the input is fixed.
      expect(
        createRepository().resolveCashPromoAmounts(
          SessionTransactionType.BET,
          '10',
          walletType as string | null | undefined,
        ),
      ).toEqual({
        betAmountCash: '0',
        betAmountPromo: '0',
        winAmountCash: '0',
        winAmountPromo: '0',
      });
    },
  );
});
