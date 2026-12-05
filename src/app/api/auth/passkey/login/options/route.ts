import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { getSettings } from '@/lib/settings';
import { rateLimit, rateLimitHeaders } from '@/lib/rate-limit';
import { relyingParty, saveChallenge } from '@/lib/auth/passkeys';
import { ok, readJson, tooMany, withApi } from '@/lib/api/respond';
import { ipKey } from '@/lib/api/actor';

export const POST = withApi(async (request: Request) => {
  const settings = await getSettings();
  const limit = await rateLimit(ipKey(request, 'passkey'), settings.rateLimitAuthPerMin, 60);
  if (!limit.allowed) return tooMany('Too many tries. Wait a minute and try again.', rateLimitHeaders(limit));
  const body = await readJson<{ credentialId?: string }>(request);
  const id = typeof body.credentialId === 'string' && /^[\w-]{10,400}$/.test(body.credentialId) ? body.credentialId : null;
  const options = await generateAuthenticationOptions({
    rpID: relyingParty().rpID,
    userVerification: 'required',
    allowCredentials: id ? [{ id }] : [],
  });
  const challengeId = await saveChallenge('login', options.challenge, null);
  return ok({ options, challengeId });
});

export const dynamic = 'force-dynamic';
