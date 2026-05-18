import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '@db/prisma/prisma.service';

// Closes PlayerGameSession rows that have gone inactive. Required by
// ms-casino-optimove to derive Optimove's `Ticket_Status` (Open vs Win/Loss)
// and to cursor the incremental Bets feed by `closedAt`.
//
// A session is considered closed when:
//   - closedAt IS NULL (not already closed)
//   - createdAt is older than INACTIVITY_THRESHOLD (don't close brand-new
//     sessions that haven't had time to receive their first transaction yet)
//   - no GameSessionTransaction has been updated within the threshold window
//   - no PendingGameWin attached (a pending win means a round is still in
//     flight — closing would lose the eventual settlement event)
@Injectable()
export class SessionsSweeperService {
  private readonly logger = new Logger(SessionsSweeperService.name);
  private static readonly INACTIVITY_THRESHOLD_MS = 30 * 60 * 1000; // 30 min

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_5_MINUTES, { name: 'sessions-sweeper' })
  async sweep(): Promise<void> {
    const startedAt = Date.now();
    const cutoff = new Date(
      startedAt - SessionsSweeperService.INACTIVITY_THRESHOLD_MS,
    );

    try {
      const result = await this.prisma.playerGameSession.updateMany({
        where: {
          closedAt: null,
          createdAt: { lt: cutoff },
          NOT: {
            transactions: { some: { updatedAt: { gt: cutoff } } },
          },
          pendingWins: { none: {} },
        },
        data: { closedAt: new Date() },
      });

      if (result.count > 0) {
        this.logger.log({
          event: 'sessions.swept',
          closedCount: result.count,
          cutoff: cutoff.toISOString(),
          durationMs: Date.now() - startedAt,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error({
        event: 'sessions.sweep_failed',
        error: message,
        durationMs: Date.now() - startedAt,
      });
    }
  }
}
