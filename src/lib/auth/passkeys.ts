import 'server-only';
import { prisma } from '@/lib/db';
import { env } from '@/lib/env';

/**
 * Fingerprint / face sign-in (WebAuthn passkeys), as in the Resin Art admin app (owner, 5 Dec 2026).
 * The passkey belongs to the app's own host (APP_URL); user verification (fingerprint, face or screen lock) is
 * always required, so a passkey sign-in counts as two factors and skips the authenticator-app code.
 */
export function relyingParty(): { rpID: string; origin: string; rpName: string } {
  const url = new URL(env.appUrl);
  return { rpID: url.hostname, origin: url.origin, rpName: env.appName };
}

const CHALLENGE_MS = 5 * 60_000;

export async function saveChallenge(kind: 'register' | 'login', challenge: string, userId: string | null) {
  await prisma.webauthnChallenge.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  const row = await prisma.webauthnChallenge.create({
    data: { kind, challenge, userId, expiresAt: new Date(Date.now() + CHALLENGE_MS) },
  });
  return row.id;
}

/** A challenge is used once: taken out whether or not it is still fresh. */
export async function takeChallenge(id: unknown, kind: 'register' | 'login') {
  if (typeof id !== 'string' || !/^[a-z0-9]{10,40}$/i.test(id)) return null;
  const row = await prisma.webauthnChallenge.findUnique({ where: { id } });
  if (!row) return null;
  await prisma.webauthnChallenge.delete({ where: { id } }).catch(() => undefined);
  if (row.kind !== kind || row.expiresAt.getTime() < Date.now()) return null;
  return row;
}

export const b64u = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
export const fromB64u = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));
