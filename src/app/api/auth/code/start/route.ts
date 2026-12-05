import { z } from 'zod';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';
import { getSettings } from '@/lib/settings';
import { rateLimit, rateLimitHeaders } from '@/lib/rate-limit';
import { emailSchema } from '@/lib/validation';
import { CODE_MINUTES, issueLoginCode } from '@/lib/auth/login-code';
import { loginCodeEmail, sendMail } from '@/lib/mailer';
import { ok, fail, readJson, tooMany, withApi } from '@/lib/api/respond';
import { ipKey } from '@/lib/api/actor';

const schema = z.object({ email: emailSchema });

/** Email a 6-digit sign-in code. The answer is the same whether or not the account exists. */
export const POST = withApi(async (request: Request) => {
  const settings = await getSettings();
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return fail('Enter your email address', 400);
  const email = parsed.data.email.trim().toLowerCase();

  const perIp = await rateLimit(ipKey(request, 'login-code'), settings.rateLimitAuthPerMin, 60);
  const perEmail = await rateLimit(`login-code:${email}`, 5, 15 * 60);
  if (!perIp.allowed || !perEmail.allowed) {
    return tooMany('Too many codes asked for. Wait a few minutes and try again.', rateLimitHeaders(perIp.allowed ? perEmail : perIp));
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (user && !user.isDisabled) {
    const code = await issueLoginCode(user.id);
    const sent = await sendMail(loginCodeEmail(user.email, code, CODE_MINUTES));
    if (!sent.sent) logger.error('login code email not sent', { error: sent.error });
  }
  return ok({ sent: true, minutes: CODE_MINUTES });
});

export const dynamic = 'force-dynamic';
