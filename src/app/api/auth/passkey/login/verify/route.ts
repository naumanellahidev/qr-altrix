import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { prisma } from '@/lib/db';
import { logSecurity } from '@/lib/audit';
import { finishSignIn } from '@/lib/auth/finish';
import { fromB64u, relyingParty, takeChallenge } from '@/lib/auth/passkeys';
import { ok, fail, readJson, withApi } from '@/lib/api/respond';

/** Sign in with the fingerprint / face of a device that turned it on. */
export const POST = withApi(async (request: Request) => {
  const body = await readJson<{ challengeId?: string; response?: { id?: string } }>(request);
  const challenge = await takeChallenge(body.challengeId, 'login');
  if (!challenge) return fail('This took too long. Please try again.', 400);

  const rp = relyingParty();
  const passkey = await prisma.passkey.findUnique({
    where: { credentialId: String(body.response?.id ?? '') },
    include: { user: true },
  });
  if (!passkey || passkey.rpId !== rp.rpID) {
    return fail('Fingerprint sign-in is not on for this device any more. Sign in with an email code.', 404, { code: 'passkey_unknown' });
  }

  let verified;
  try {
    verified = await verifyAuthenticationResponse({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      response: body.response as any,
      expectedChallenge: challenge.challenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: fromB64u(passkey.publicKey),
        counter: passkey.counter,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        transports: (passkey.transports?.split(',').filter(Boolean) as any) || undefined,
      },
    });
  } catch {
    verified = null;
  }
  if (!verified?.verified) {
    await logSecurity({ type: 'LOGIN_FAILED', userId: passkey.userId, email: passkey.user.email, headers: request.headers, meta: { reason: 'bad_passkey' } });
    return fail('Fingerprint not accepted. Please try again.', 401);
  }
  if (passkey.user.isDisabled) return fail('This account has been disabled. Contact support if you think this is a mistake.', 403);

  await prisma.passkey.update({
    where: { id: passkey.id },
    data: { counter: verified.authenticationInfo.newCounter, lastUsedAt: new Date() },
  });
  return ok(await finishSignIn(request, passkey.user, 'passkey'));
});

export const dynamic = 'force-dynamic';
