export class TransactionResultDto {
  transactionId: string;
  totalAmount: number;

  // El desglose que Games necesita guardar
  breakdown: {
    cashAmount: number; // Viene de wallets tipo REAL / REAL_UNUSED / REAL_USED
    promoAmount: number; // Viene de wallets tipo BONUS
    isJackpot: boolean; // Si el type fue JACKPOT_WIN
  };
}
