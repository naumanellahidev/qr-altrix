import { generateRegistrationOptions } from '@simplewebauthn/server';
import { prisma } from '@/lib/db';
import { getAuthContext } from '@/lib/auth';
import { relyingParty, saveChallenge } from '@/lib/auth/passkeys';
import { ok, unauthorized, withApi } from '@/lib/api/respond';

/** Turn on fingerprint sign-in for this device (signed in only). */
export const POST = withApi(async () => {
  const auth = await getAuthContext();
  if (!auth) return unauthorized();
  const rp = relyingParty();
  const existing = await prisma.passkey.findMany({ where: { userId: auth.user.id, rpId: rp.rpID }, select: { credentialId: true } });
  const options = await generateRegistrationOptions({
    rpName: rp.rpName,
    rpID: rp.rpID,
    userName: auth.user.email,
    userDisplayName: auth.user.name || auth.user.email,
    userID: new TextEncoder().encode(auth.user.id),
    attestationType: 'none',
    excludeCredentials: existing.map((p) => ({ id: p.credentialId })),
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
  });
  const challengeId = await saveChallenge('register', options.challenge, auth.user.id);
  return ok({ options, challengeId });
});

export const dynamic = 'force-dynamic';
