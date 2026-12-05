import { describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown> & { id: string };
const rows: Row[] = [];
vi.mock('@/lib/db', () => ({
  prisma: {
    generatedQRCode: {
      findUnique: async ({ where }: { where: { visitorId_dataHash: { visitorId: string; dataHash: string } } }) =>
        rows.find((r) => r.visitorId === where.visitorId_dataHash.visitorId && r.dataHash === where.visitorId_dataHash.dataHash) ?? null,
      create: async ({ data }: { data: Row }) => { const r = { ...data, downloads: 1, id: `g${rows.length + 1}` }; rows.push(r); return r; },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> & { downloads: { increment: number } } }) => {
        const r = rows.find((x) => x.id === where.id)!;
        Object.assign(r, { ...data, downloads: (r.downloads as number) + data.downloads.increment });
        return r;
      },
    },
  },
}));

const { maskPayload, maskContent, MASK } = await import('@/lib/qr/mask');
const { recordGeneratedCode, cleanSource, cleanReferrer } = await import('@/lib/generated-codes');

const headers = (ua = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36') =>
  new Headers({ 'user-agent': ua, 'x-forwarded-for': '203.0.113.9', host: 'qraltrix.co.uk' });

describe('secrets are masked for the admin', () => {
  it('Wi-Fi password in the encoded text', () => {
    expect(maskPayload(String.raw`WIFI:T:WPA;S:Home;P:my\;secret;H:false;;`)).toBe(`WIFI:T:WPA;S:Home;P:${MASK};H:false;;`);
    expect(maskPayload('WIFI:P:abc;S:Cafe;;')).toBe(`WIFI:P:${MASK};S:Cafe;;`);
    expect(maskPayload('https://example.com/?P:x')).toBe('https://example.com/?P:x');
  });
  it('password fields in content', () => {
    expect(maskContent({ ssid: 'Home', password: 'secret', url: 'https://x.pk' })).toEqual({ ssid: 'Home', password: MASK, url: 'https://x.pk' });
    expect(maskContent(null)).toEqual({});
  });
});

describe('visitor codes', () => {
  it('keeps only our own page path and the other site host', () => {
    expect(cleanSource('/qr-code-generator/wifi?x=1')).toBe('/qr-code-generator/wifi');
    expect(cleanSource('https://evil.example/x')).toBeNull();
    expect(cleanReferrer('https://www.google.com/search?q=qr', 'qraltrix.co.uk')).toBe('google.com');
    expect(cleanReferrer('https://qraltrix.co.uk/', 'qraltrix.co.uk')).toBeNull();
  });

  it('one row per visitor and content; more downloads count up with their formats; passwords never stored', async () => {
    const wifi = 'WIFI:T:WPA;S:Home;P:secret;;';
    await recordGeneratedCode({ headers: headers(), data: wifi, format: 'png', qrType: 'WIFI', source: '/', ref: 'https://www.google.com/' });
    await recordGeneratedCode({ headers: headers(), data: wifi, format: 'svg', qrType: 'WIFI', source: '/' });
    expect(rows).toHaveLength(1);
    expect(rows[0].downloads).toBe(2);
    expect(rows[0].formats).toBe('png,svg');
    expect(rows[0].data).not.toContain('secret');
    expect(rows[0].referrer).toBe('google.com');
    expect(rows[0].deviceType).toBe('mobile');
    await recordGeneratedCode({ headers: headers(), data: 'https://another.pk', format: 'png' });
    expect(rows).toHaveLength(2);
  });

  it('bots are not recorded', async () => {
    const before = rows.length;
    await recordGeneratedCode({ headers: headers('Googlebot/2.1'), data: 'https://bot.pk', format: 'png' });
    expect(rows).toHaveLength(before);
  });
});
