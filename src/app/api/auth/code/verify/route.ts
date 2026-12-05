import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { logSecurity } from '@/lib/audit';
import { getSettings } from '@/lib/settings';
import { rateLimit, rateLimitHeaders } from '@/lib/rate-limit';
import { emailSchema } from '@/lib/validation';
import { checkLoginCode } from '@/lib/auth/login-code';
import { finishSignIn, verifySecondFactor } from '@/lib/auth/finish';
import { ok, fail, readJson, tooMany, withApi } from '@/lib/api/respond';
import { ipKey } from '@/lib/api/actor';

const schema = z.object({
  email: emailSchema,
  code: z.string().trim().max(12),
  totp: z.string().trim().max(12).optional(),
});

/** Sign in with the emailed code. An account with two-factor sign-in also gives its authenticator code. */
export const POST = withApi(async (request: Request) => {
  const settings = await getSettings();
  const limit = await rateLimit(ipKey(request, 'login-code-verify'), settings.rateLimitAuthPerMin, 60);
  if (!limit.allowed) return tooMany('Too many tries. Wait a minute and try again.', rateLimitHeaders(limit));

  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return fail('Type the 6-digit code from the email', 400);
  const email = parsed.data.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  const wrong = () => fail('That code is not right, or it has expired. Ask for a new one.', 401, { fields: { code: 'Incorrect code' } });
  if (!user) return wrong();

  // Asked before the emailed code is used up, so the person can add it and send both together.
  if (user.twoFactorEnabled && !parsed.data.totp) {
    return NextResponse.json(
      { ok: false, error: 'Enter the 6-digit code from your authenticator app', requiresTwoFactor: true },
      { status: 401 },
    );
  }

  if (!(await checkLoginCode(user.id, parsed.data.code))) {
    await logSecurity({ type: 'LOGIN_FAILED', userId: user.id, email, headers: request.headers, meta: { reason: 'bad_email_code' } });
    return wrong();
  }
  if (user.isDisabled) return fail('This account has been disabled. Contact support if you think this is a mistake.', 403);
  if (user.twoFactorEnabled && !(await verifySecondFactor(user.id, parsed.data.totp ?? ''))) {
    await logSecurity({ type: 'LOGIN_FAILED', userId: user.id, email, headers: request.headers, meta: { reason: 'bad_2fa_code' } });
    return fail('The authenticator code is not right. Ask for a new email code and try again.', 401, { fields: { totp: 'Incorrect code' } });
  }

  // Getting the code proves the address.
  if (!user.emailVerifiedAt) await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
  return ok(await finishSignIn(request, user, 'email_code'));
});

export const dynamic = 'force-dynamic';
