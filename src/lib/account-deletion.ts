import 'server-only';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';
import { logSecurity } from '@/lib/audit';
import { accountDeletionEmail, sendMail } from '@/lib/mailer';

/**
 * Account deletion is scheduled, never at once (owner, 5 Dec 2026): the person's codes keep working for 30 days,
 * signing in and pressing "Keep my account" cancels it, a reminder goes out 3 days before. Then the account goes
 * with the workspaces it owns; their links are retired for good by the RetiredCode trigger.
 */
export const ACCOUNT_DELETION_DAYS = 30;
export const LIVE_DAYS = 30;

/** Codes of the workspaces this person owns that were scanned in the last 30 days (probably printed). */
export async function liveCodesOf(userId: string, take = 200) {
  return prisma.qRCode.findMany({
    where: {
      workspace: { ownerId: userId },
      status: { not: 'DELETED' },
      lastScanAt: { gte: new Date(Date.now() - LIVE_DAYS * 86_400_000) },
    },
    orderBy: { lastScanAt: 'desc' },
    take,
    include: { customDomain: { select: { host: true, status: true } } },
  });
}

/** Maintenance: reminders 3 days ahead, then the deletions that are due. */
export async function runScheduledAccountDeletions(now = new Date()): Promise<{ reminded: number; deleted: number }> {
  let reminded = 0;
  let deleted = 0;
  const soon = await prisma.user.findMany({
    where: { deletionDueAt: { lte: new Date(now.getTime() + 3 * 86_400_000), gt: now }, deletionRemindedAt: null },
    select: { id: true, email: true, deletionDueAt: true },
    take: 200,
  });
  for (const u of soon) {
    const live = await liveCodesOf(u.id, 500);
    await sendMail(accountDeletionEmail(u.email, u.deletionDueAt!, live.length, true)).catch(() => undefined);
    await prisma.user.update({ where: { id: u.id }, data: { deletionRemindedAt: now } });
    reminded += 1;
  }
  const due = await prisma.user.findMany({
    where: { deletionDueAt: { lte: now } },
    select: { id: true, email: true },
    take: 100,
  });
  for (const u of due) {
    try {
      const codes = await prisma.qRCode.count({ where: { workspace: { ownerId: u.id } } });
      await logSecurity({ type: 'ACCOUNT_DELETED', email: u.email, meta: { scheduled: 'done', qrCodes: codes } });
      // Cascades remove workspaces, codes and scans; the trigger keeps every link retired.
      await prisma.user.delete({ where: { id: u.id } });
      deleted += 1;
    } catch (error) {
      logger.error('scheduled account deletion failed', { userId: u.id, error: (error as Error).message });
    }
  }
  return { reminded, deleted };
}
