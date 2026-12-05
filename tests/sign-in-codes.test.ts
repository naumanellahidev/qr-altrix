import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory stand-ins for the two tables these helpers use.
type Row = Record<string, unknown> & { id: string };
const codes: Row[] = [];
const challenges: Row[] = [];
let seq = 0;
const match = (r: Row, where: Record<string, unknown>) => Object.entries(where).every(([k, v]) => r[k] === v);

vi.mock('@/lib/db', () => ({
  prisma: {
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
    loginCode: {
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
        for (let i = codes.length - 1; i >= 0; i--) if (match(codes[i], where)) codes.splice(i, 1);
      },
      create: async ({ data }: { data: Row }) => { const r = { attempts: 0, usedAt: null, createdAt: new Date(), ...data, id: `c${++seq}` }; codes.push(r); return r; },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => codes.filter((r) => match(r, where)).at(-1) ?? null,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Row }) => {
        const hit = codes.filter((r) => match(r, where)); hit.forEach((r) => Object.assign(r, data)); return { count: hit.length };
      },
      update: async ({ where, data }: { where: { id: string }; data: { attempts: { increment: number } } }) => {
        const r = codes.find((x) => x.id === where.id)!; r.attempts = (r.attempts as number) + data.attempts.increment; return r;
      },
    },
    webauthnChallenge: {
      deleteMany: async () => ({ count: 0 }),
      create: async ({ data }: { data: Row }) => { const r = { ...data, id: `ch${++seq}abcdefghij` }; challenges.push(r); return r; },
      findUnique: async ({ where }: { where: { id: string } }) => challenges.find((r) => r.id === where.id) ?? null,
      delete: async ({ where }: { where: { id: string } }) => { const i = challenges.findIndex((r) => r.id === where.id); challenges.splice(i, 1); },
    },
  },
}));

const { issueLoginCode, checkLoginCode } = await import('@/lib/auth/login-code');
const { saveChallenge, takeChallenge } = await import('@/lib/auth/passkeys');

describe('email sign-in codes', () => {
  beforeEach(() => { codes.length = 0; });

  it('is 6 digits, stored only as a hash, and works once', async () => {
    const code = await issueLoginCode('u1');
    expect(code).toMatch(/^\d{6}$/);
    expect(JSON.stringify(codes)).not.toContain(code);
    expect(await checkLoginCode('u1', code)).toBe(true);
    expect(await checkLoginCode('u1', code)).toBe(false);
  });

  it('a new code replaces the old one; another account cannot use it', async () => {
    const first = await issueLoginCode('u1');
    const second = await issueLoginCode('u1');
    if (first !== second) expect(await checkLoginCode('u1', first)).toBe(false);
    expect(await checkLoginCode('u2', second)).toBe(false);
    expect(await checkLoginCode('u1', second)).toBe(true);
  });

  it('five wrong tries end the code', async () => {
    const code = await issueLoginCode('u1');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect(await checkLoginCode('u1', wrong)).toBe(false);
    expect(await checkLoginCode('u1', code)).toBe(false);
  });

  it('an expired code does not work', async () => {
    const code = await issueLoginCode('u1');
    codes[0].expiresAt = new Date(Date.now() - 1000);
    expect(await checkLoginCode('u1', code)).toBe(false);
  });
});

describe('fingerprint challenges', () => {
  it('are used once and only for their own kind', async () => {
    const id = await saveChallenge('login', 'abc', null);
    expect(await takeChallenge(id, 'register')).toBeNull();
    const id2 = await saveChallenge('login', 'abc', null);
    expect((await takeChallenge(id2, 'login'))?.challenge).toBe('abc');
    expect(await takeChallenge(id2, 'login')).toBeNull();
    expect(await takeChallenge('../../x', 'login')).toBeNull();
  });
});
