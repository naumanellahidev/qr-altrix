import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { clearSessionCookie } from '@/lib/auth/session';
import { verifyPassword } from '@/lib/hash';
import { fail, ok, readJson, withApi } from '@/lib/api/respond';
import { logSecurity } from '@/lib/audit';
import { accountDeletionEmail, sendMail } from '@/lib/mailer';
import { ACCOUNT_DELETION_DAYS, liveCodesOf } from '@/lib/account-deletion';
import { shortLinkFor } from '@/lib/routing/resolve';

const schema = z.object({
  password: z.string().max(200).optional(),
  confirm: z.literal('DELETE'),
});

/**
 * Schedules deletion of the signed-in user's account (owner, 5 Dec 2026: never at once); see lib/account-deletion.
 */
export const DELETE = withApi(async (request: Request) => {
  const auth = await requireAuth();

  if (!auth.membership.canDeleteOwnAccount) {
    return fail('An administrator has disabled self-deletion for your account. Ask them to remove it for you.', 403);
  }

  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) {
    return fail('Type DELETE to confirm', 400, { fields: { confirm: 'Type DELETE to confirm' } });
  }

  if (auth.user.passwordHash) {
    const valid = await verifyPassword(parsed.data.password ?? '', auth.user.passwordHash);
    if (!valid) {
      return fail('That password is not right', 400, { fields: { password: 'Incorrect password' } });
    }
  }

  const due = new Date(Date.now() + ACCOUNT_DELETION_DAYS * 86_400_000);
  await prisma.user.update({
    where: { id: auth.user.id },
    data: { deletionRequestedAt: new Date(), deletionDueAt: due, deletionRemindedAt: null },
  });
  const live = await liveCodesOf(auth.user.id);
  await logSecurity({
    type: 'ACCOUNT_DELETED',
    userId: auth.user.id,
    email: auth.user.email,
    headers: request.headers,
    meta: { scheduled: true, dueAt: due.toISOString(), liveCodes: live.length },
  });
  await sendMail(accountDeletionEmail(auth.user.email, due, live.length)).catch(() => undefined);
  await clearSessionCookie();
  return ok({ scheduled: true, dueAt: due.toISOString() });
});

/** GET /api/account — before deleting: the live codes that would stop, and when. */
export const GET = withApi(async () => {
  const auth = await requireAuth();
  const live = await liveCodesOf(auth.user.id);
  return ok({
    deletionDueAt: auth.user.deletionDueAt?.toISOString() ?? null,
    days: ACCOUNT_DELETION_DAYS,
    liveCodes: live.map((qr) => ({
      id: qr.id,
      name: qr.name,
      link: qr.kind === 'DYNAMIC' ? shortLinkFor(qr) : null,
      scans: qr.scanCount,
      lastScanAt: qr.lastScanAt?.toISOString() ?? null,
    })),
  });
});

/** POST /api/account — keep the account (cancel a scheduled deletion). */
export const POST = withApi(async (request: Request) => {
  const auth = await requireAuth();
  await prisma.user.update({
    where: { id: auth.user.id },
    data: { deletionRequestedAt: null, deletionDueAt: null, deletionRemindedAt: null },
  });
  await logSecurity({ type: 'LOGIN', userId: auth.user.id, email: auth.user.email, headers: request.headers, meta: { deletionCancelled: true } });
  return ok({ kept: true });
});
