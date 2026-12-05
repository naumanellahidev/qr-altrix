import 'server-only';
import { prisma } from '@/lib/db';
import { logSecurity } from '@/lib/audit';
import { claimDraft } from '@/lib/drafts';
import { ensureWorkspace, startSession } from '@/lib/auth';
import { readDraftSessionId } from '@/lib/auth/session';
import { verifyTotp } from '@/lib/totp';

export type SignInVia = 'password' | 'passkey' | 'email_code';

/** Every way of signing in ends here: workspace, session cookie, a draft from the homepage, the security log. */
export async function finishSignIn(
  request: Request,
  user: { id: string; email: string },
  via: SignInVia,
  workspaceId?: string | null,
) {
  let wsId = workspaceId ?? null;
  if (!wsId) {
    const membership = await prisma.workspaceMember.findFirst({
      where: { userId: user.id, status: 'ACTIVE' },
      orderBy: { invitedAt: 'asc' },
    });
    wsId = membership?.workspaceId ?? (await ensureWorkspace(user.id)).id;
  }

  await startSession(user.id, wsId);

  const qrCodeId = await claimDraft({
    sessionId: await readDraftSessionId(),
    userId: user.id,
    workspaceId: wsId,
    headers: request.headers,
  });

  await logSecurity({
    type: 'LOGIN',
    userId: user.id,
    workspaceId: wsId,
    email: user.email,
    headers: request.headers,
    meta: { via, claimedDraft: Boolean(qrCodeId) },
  });

  return { userId: user.id, workspaceId: wsId, claimedDraft: Boolean(qrCodeId), qrCodeId };
}

/** The authenticator-app code (or a one-time recovery code, used up here) of an account with two-factor sign-in. */
export async function verifySecondFactor(userId: string, code: string): Promise<boolean> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const valid = user.twoFactorSecret ? verifyTotp(user.twoFactorSecret, code) : false;
  if (valid) return true;
  const recoveryCodes = (user.twoFactorRecovery ?? '').split(',').filter(Boolean);
  const wanted = code.trim().toUpperCase();
  if (!recoveryCodes.includes(wanted)) return false;
  // A recovery code is single-use.
  await prisma.user.update({
    where: { id: user.id },
    data: { twoFactorRecovery: recoveryCodes.filter((value) => value !== wanted).join(',') },
  });
  return true;
}
