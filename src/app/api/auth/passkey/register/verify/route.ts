import { verifyRegistrationResponse } from '@simplewebauthn/server';
import { prisma } from '@/lib/db';
import { getAuthContext } from '@/lib/auth';
import { logSecurity } from '@/lib/audit';
import { b64u, relyingParty, takeChallenge } from '@/lib/auth/passkeys';
import { ok, fail, readJson, unauthorized, withApi } from '@/lib/api/respond';

export const POST = withApi(async (request: Request) => {
  const auth = await getAuthContext();
  if (!auth) return unauthorized();
  const body = await readJson<{ challengeId?: string; response?: unknown; deviceName?: string }>(request);
  const challenge = await takeChallenge(body.challengeId, 'register');
  if (!challenge || challenge.userId !== auth.user.id) return fail('This took too long. Please try again.', 400);

  const rp = relyingParty();
  let verified;
  try {
    verified = await verifyRegistrationResponse({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      response: body.response as any,
      expectedChallenge: challenge.challenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.rpID,
      requireUserVerification: true,
    });
  } catch {
    return fail('Fingerprint sign-in was not turned on. Please try again.', 400);
  }
  if (!verified.verified || !verified.registrationInfo) return fail('Fingerprint sign-in was not turned on. Please try again.', 400);

  const cred = verified.registrationInfo.credential;
  const taken = await prisma.passkey.findUnique({ where: { credentialId: cred.id } });
  if (taken && taken.userId !== auth.user.id) return fail('This fingerprint already belongs to another account.', 409);
  const deviceName = String(body.deviceName ?? '').trim().slice(0, 80) || 'This device';
  await prisma.passkey.upsert({
    where: { credentialId: cred.id },
    create: {
      userId: auth.user.id,
      credentialId: cred.id,
      publicKey: b64u(cred.publicKey),
      counter: cred.counter ?? 0,
      transports: cred.transports?.join(',') || null,
      rpId: rp.rpID,
      deviceName,
    },
    update: { publicKey: b64u(cred.publicKey), counter: cred.counter ?? 0, deviceName },
  });
  await logSecurity({
    type: 'PASSKEY_ADDED',
    userId: auth.user.id,
    workspaceId: auth.workspace.id,
    email: auth.user.email,
    headers: request.headers,
    meta: { device: deviceName },
  });
  return ok({ credentialId: cred.id, email: auth.user.email });
});

export const dynamic = 'force-dynamic';
