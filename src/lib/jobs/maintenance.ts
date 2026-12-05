import 'server-only';
import { prisma } from '../db';
import { getSettings } from '../settings';
import { logger } from '../logger';

/**
 * Housekeeping. Deliberately conservative: it removes expired tokens, abandoned
 * anonymous drafts and — only when an admin has set a retention period — old scan rows.
 * It never touches QR codes on its own, because codes do not expire. The only codes that go are those of accounts
 * whose owners asked to delete them, 30 days later, after two emails (lib/account-deletion).
 */
export async function runMaintenance(): Promise<{
  draftsRemoved: number;
  tokensRemoved: number;
  scansRemoved: number;
}> {
  const now = new Date();
  const settings = await getSettings();

  const drafts = await prisma.anonymousQRDraft.deleteMany({ where: { expiresAt: { lt: now } } });
  // Threat feeds hourly; once a day: live destinations re-checked, own domain watched (lib/safety/watch).
  const { runSafetyWatch } = await import('../safety/watch');
  await runSafetyWatch(now).catch((error: Error) => logger.error('safety watch failed', { error: error.message }));
  // Accounts whose owners asked to delete them: reminder 3 days ahead, deletion when due (lib/account-deletion).
  const { runScheduledAccountDeletions } = await import('../account-deletion');
  await runScheduledAccountDeletions(now).catch((error: Error) => logger.error('account deletions failed', { error: error.message }));
  // Codes visitors made on the public generator: kept 180 days after the last download (admin view).
  await prisma.generatedQRCode.deleteMany({ where: { lastAt: { lt: new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000) } } });
  // Sign-in codes and fingerprint challenges that ran out.
  await prisma.loginCode.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }] } });
  await prisma.webauthnChallenge.deleteMany({ where: { expiresAt: { lt: now } } });

  const [resets, verifications] = await Promise.all([
    prisma.passwordResetToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }] },
    }),
    prisma.emailVerificationToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }] },
    }),
  ]);

  let scansRemoved = 0;
  if (settings.analyticsRetentionDays > 0) {
    const cutoff = new Date(now.getTime() - settings.analyticsRetentionDays * 24 * 60 * 60 * 1000);
    const result = await prisma.scanEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });
    scansRemoved = result.count;
  }

  const summary = {
    draftsRemoved: drafts.count,
    tokensRemoved: resets.count + verifications.count,
    scansRemoved,
  };
  logger.info('maintenance complete', summary);
  return summary;
}
