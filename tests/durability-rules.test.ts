import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Owner's acceptance list (5 Dec 2026) — the rules that do not need a real database. The trigger that retires codes
 * is tested on real Postgres in retired-codes-db.test.ts.
 */
const db = vi.hoisted(() => ({
  qr: null as null | Record<string, unknown>,
  updates: [] as Record<string, unknown>[],
  retired: null as null | { workspaceId: string | null },
  live: [] as { id: string }[],
  mails: [] as { to: string; subject: string }[],
  reports: [] as Record<string, unknown>[],
  users: [] as { id: string; email: string; deletionDueAt: Date; deletionRemindedAt?: Date | null }[],
  deletedUsers: [] as string[],
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    $queryRaw: async () => db.live,
    retiredCode: { findUnique: async () => db.retired },
    qRCode: {
      findFirst: async () => db.qr,
      findUnique: async () => db.qr,
      update: async ({ data }: { data: Record<string, unknown> }) => { db.updates.push(data); return { ...db.qr, ...data }; },
      delete: async () => db.qr,
      count: async () => 0,
      findMany: async () => [],
    },
    abuseReport: { create: async ({ data }: { data: Record<string, unknown> }) => { db.reports.push(data); return data; }, findFirst: async () => null },
    threatEntry: { findMany: async () => [] },
    user: {
      findMany: async ({ where }: { where: { deletionRemindedAt?: null; deletionDueAt: { lte: Date; gt?: Date } } }) =>
        db.users.filter((u) => u.deletionDueAt <= where.deletionDueAt.lte && (!where.deletionDueAt.gt || u.deletionDueAt > where.deletionDueAt.gt) && (where.deletionRemindedAt !== null || !u.deletionRemindedAt)),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => { Object.assign(db.users.find((u) => u.id === where.id)!, data); },
      delete: async ({ where }: { where: { id: string } }) => { db.deletedUsers.push(where.id); },
    },
  },
}));
vi.mock('@/lib/audit', () => ({ logSecurity: async () => {}, logActivity: async () => {} }));
vi.mock('@/lib/jobs/webhook', () => ({ deliverWebhookEvent: async () => {} }));
vi.mock('@/lib/mailer', async (orig) => ({
  ...(await orig<typeof import('@/lib/mailer')>()),
  sendMail: async (m: { to: string; subject: string }) => { db.mails.push(m); return { sent: true }; },
}));

const service = await import('@/lib/qr/service');
const threats = await import('@/lib/safety/threats');
const { disableForThreat } = await import('@/lib/safety/watch');
const { runScheduledAccountDeletions } = await import('@/lib/account-deletion');
const { evaluateAccess } = await import('@/lib/routing/evaluate');

const ctx = { workspaceId: 'ws1', userId: 'u1' };
beforeEach(() => {
  db.qr = null; db.updates = []; db.retired = null; db.live = []; db.mails = []; db.reports = []; db.users = []; db.deletedUsers = [];
});

describe('a short code is never re-assigned', () => {
  it('a value retired by another workspace is taken; its own workspace may reuse it', async () => {
    db.retired = { workspaceId: 'ws_old' };
    expect(await service.platformValueTaken('Menu', { workspaceId: 'ws1' })).toBe(true);
    expect(await service.platformValueTaken('Menu', { workspaceId: 'ws_old' })).toBe(false);
    expect(await service.platformValueTaken('Menu')).toBe(true);
  });
  it('a live value in any case is taken', async () => {
    db.live = [{ id: 'other' }];
    expect(await service.platformValueTaken('MENU', { workspaceId: 'ws1' })).toBe(true);
  });
});

describe('deleting a code with live scans needs explicit confirmation', () => {
  it('scanned in the last 30 days: refused without the name, done with it', async () => {
    db.qr = { id: 'q1', name: 'Wedding card', lastScanAt: new Date(Date.now() - 86_400_000) };
    await expect(service.deleteQrCode('q1', ctx)).rejects.toThrow();
    expect(db.updates).toHaveLength(0);
    await service.deleteQrCode('q1', ctx, false, 'Wedding card');
    expect(db.updates[0]).toMatchObject({ status: 'DELETED' });
  });
  it('not scanned recently: no name needed', async () => {
    db.qr = { id: 'q2', name: 'Old flyer', lastScanAt: new Date(Date.now() - 90 * 86_400_000) };
    await service.deleteQrCode('q2', ctx);
    expect(db.updates[0]).toMatchObject({ status: 'DELETED' });
  });
});

describe('soft-deleted codes restore fully', () => {
  it('status back to ACTIVE and the deletion cleared', async () => {
    db.qr = { id: 'q3', name: 'Menu', status: 'DELETED' };
    await service.restoreQrCode('q3', ctx);
    expect(db.updates[0]).toEqual({ status: 'ACTIVE', deletedAt: null });
  });
});

describe('destination scanning runs on edit, not only on creation', () => {
  it('an edit to a listed URL is refused', async () => {
    const spy = vi.spyOn(threats, 'findThreats');
    db.qr = { id: 'q4', name: 'Promo', kind: 'DYNAMIC', type: 'WEBSITE', status: 'ACTIVE', content: { url: 'https://ok.example' } };
    vi.spyOn(await import('@/lib/db').then((m) => m.prisma.threatEntry), 'findMany').mockResolvedValueOnce([
      { kind: 'url', value: 'evil.example/login', source: 'openphish' },
    ] as never);
    await expect(service.updateQrCode('q4', { content: { url: 'https://evil.example/login' } } as never, ctx)).rejects.toMatchObject({
      errors: { url: expect.stringContaining('public list of phishing') },
    });
    expect(spy).toHaveBeenCalled();
  });
  it('the user-name trick is refused without any feed', async () => {
    await expect(service.assertDestinationsSafe({ url: 'https://bank.com@evil.example/' })).rejects.toMatchObject({
      errors: { url: expect.stringContaining('user name') },
    });
  });
});

describe('no background job breaks a live code without telling the owner', () => {
  it('a code switched off for a listed destination emails its owner the reason', async () => {
    db.qr = { id: 'q5', name: 'Shop', status: 'ACTIVE', workspaceId: 'ws1', workspace: { id: 'ws1', owner: { email: 'owner@x.test' } } };
    await disableForThreat('q5', { url: 'https://evil.example/x', match: 'url', source: 'openphish' });
    expect(db.updates[0]).toMatchObject({ status: 'ADMIN_DISABLED' });
    expect(String(db.updates[0].adminDisabledReason)).toContain('evil.example');
    expect(db.mails.map((m) => m.to)).toEqual(['owner@x.test']);
  });
  it('a scheduled account deletion reminds 3 days ahead and deletes only when due', async () => {
    const now = new Date('2026-12-05T00:00:00Z');
    db.users = [
      { id: 'soon', email: 'soon@x.test', deletionDueAt: new Date(now.getTime() + 2 * 86_400_000), deletionRemindedAt: null },
      { id: 'due', email: 'due@x.test', deletionDueAt: new Date(now.getTime() - 1000), deletionRemindedAt: now },
    ];
    const r = await runScheduledAccountDeletions(now);
    expect(db.mails.map((m) => m.to)).toContain('soon@x.test');
    expect(db.deletedUsers).toEqual(['due']);
    expect(r).toEqual({ reminded: 1, deleted: 1 });
  });
});

describe('the failure page gets the right reason', () => {
  const base = { scheduleEnabled: false, scanLimitEnabled: false, scanCount: 0, createdAt: new Date() };
  it.each([
    ['DELETED', 'deleted'],
    ['PAUSED', 'paused'],
    ['ADMIN_DISABLED', 'admin_disabled'],
  ] as const)('%s -> %s', (status, reason) => {
    const out = evaluateAccess({ ...base, status } as never);
    expect(out).toMatchObject({ kind: 'inactive', reason });
  });
});

describe('editing a code with a saved design', () => {
  it('never writes the design row id, qrCodeId or timestamps back', async () => {
    const { prisma } = await import('@/lib/db');
    let sent: Record<string, unknown> | null = null;
    vi.spyOn(prisma.qRCode, 'update').mockImplementationOnce((async ({ data }: { data: Record<string, unknown> }) => {
      sent = data;
      return { ...db.qr, ...data };
    }) as never);
    (prisma as unknown as { $transaction: unknown }).$transaction = async (fn: (tx: unknown) => unknown) => fn(prisma);
    (prisma.qRCode as unknown as { findUniqueOrThrow: unknown }).findUniqueOrThrow = async () => db.qr;
    db.qr = {
      id: 'q9', name: 'Review', kind: 'STATIC', type: 'TEXT', status: 'ACTIVE', content: { text: 'hi' },
      design: { id: 'd9', qrCodeId: 'q9', createdAt: new Date(), updatedAt: new Date(), fgColor: '#D63A52', frame: 'pill-top' },
    };
    await service.updateQrCode('q9', { design: { fgColor: '#111111' } } as never, ctx).catch(() => undefined);
    const upsert = (sent as unknown as { design: { upsert: { create: Record<string, unknown> } } } | null)?.design.upsert.create;
    expect(upsert).toBeTruthy();
    expect(upsert).not.toHaveProperty('qrCodeId');
    expect(upsert).not.toHaveProperty('id');
    expect(upsert).toMatchObject({ fgColor: '#111111', frame: 'pill-top' });
  });
});
