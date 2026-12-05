import 'server-only';
import { randomInt } from 'node:crypto';
import { prisma } from '@/lib/db';
import { signPayload, safeCompare } from '@/lib/hash';

/** Email sign-in codes: 6 digits, 10 minutes, 5 tries, one at a time, stored only as an HMAC. */
export const CODE_MINUTES = 10;
const MAX_TRIES = 5;

const hashCode = (userId: string, code: string) => signPayload(`login-code:${userId}:${code}`);

export async function issueLoginCode(userId: string): Promise<string> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await prisma.$transaction([
    prisma.loginCode.deleteMany({ where: { userId } }),
    prisma.loginCode.create({
      data: { userId, codeHash: hashCode(userId, code), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) },
    }),
  ]);
  return code;
}

/** True once for the right code; a wrong one uses up a try, and the fifth wrong try ends the code. */
export async function checkLoginCode(userId: string, code: string): Promise<boolean> {
  const row = await prisma.loginCode.findFirst({ where: { userId, usedAt: null }, orderBy: { createdAt: 'desc' } });
  if (!row || row.expiresAt.getTime() < Date.now() || row.attempts >= MAX_TRIES) return false;
  const clean = code.replace(/\D/g, '');
  if (clean.length === 6 && safeCompare(row.codeHash, hashCode(userId, clean))) {
    const used = await prisma.loginCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    return used.count === 1;
  }
  await prisma.loginCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
  return false;
}
