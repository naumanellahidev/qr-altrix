import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Owner's acceptance list (5 Dec 2026): the redirect still resolves when the analytics store is down, and a scan of a
 * code that does not work is still recorded so the owner sees it. Uses the real scan handler and the real queue
 * (no Redis -> jobs run inline), with the analytics writer failing.
 */
const state = vi.hoisted(() => ({ qr: null as null | Record<string, unknown>, jobs: [] as { name: string; data: Record<string, unknown> }[], fail: false }));

vi.mock('@/lib/routing/resolve', async (orig) => ({
  ...(await orig<typeof import('@/lib/routing/resolve')>()),
  resolveQr: async () => state.qr,
}));
vi.mock('@/lib/routing/password', () => ({ isPasswordVerified: async () => false }));
vi.mock('@/lib/settings', () => ({ getSettings: async () => ({ expiryEnabled: false }) }));
vi.mock('@/lib/jobs', () => ({
  processJob: async (name: string, data: Record<string, unknown>) => {
    state.jobs.push({ name, data });
    if (state.fail) throw new Error('analytics database is down');
  },
}));

const { handleScan } = await import('@/lib/routing/scan-handler');

const code = (over: Record<string, unknown> = {}) => ({
  id: 'q1', workspaceId: 'ws1', kind: 'DYNAMIC', type: 'WEBSITE', status: 'ACTIVE', deletedAt: null,
  content: { url: 'https://venue.example/map' }, destinations: [{ id: 'd1', kind: 'DEFAULT', url: 'https://venue.example/map', priority: 0, matchValue: null }],
  passwordHash: null, scheduleEnabled: false, scheduleStart: null, scheduleEnd: null, timeRules: null,
  scanLimitEnabled: false, scanLimitMax: null, scanCount: 3, utm: null, createdAt: new Date(), lastScanAt: null,
  workspace: { id: 'ws1', name: 'W', isDisabled: false }, customDomain: null, design: null, shortCode: 'Abc1234', slug: null,
  ...over,
});
const scan = () =>
  handleScan(new Request('https://qraltrix.co.uk/r/Abc1234', { headers: { 'user-agent': 'Mozilla/5.0 (iPhone) Safari/604.1' } }), 'Abc1234');

beforeEach(() => { state.jobs = []; state.fail = false; });

describe('the redirect path', () => {
  it('still redirects when the analytics store is down', async () => {
    state.qr = code();
    state.fail = true;
    const res = await scan();
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('venue.example/map');
  });

  it('records a scan of a deleted code (BLOCKED) and shows the deleted reason', async () => {
    state.qr = code({ status: 'DELETED', deletedAt: new Date() });
    const res = await scan();
    expect(res.headers.get('location')).toContain('reason=deleted');
    await new Promise((r) => setTimeout(r, 10));
    expect(state.jobs.find((j) => j.name === 'scan.record')?.data).toMatchObject({ qrCodeId: 'q1', kind: 'BLOCKED' });
  });

  it('a code that does not exist says so', async () => {
    state.qr = null;
    const res = await scan();
    expect(res.headers.get('location')).toContain('reason=not_found');
  });
});
