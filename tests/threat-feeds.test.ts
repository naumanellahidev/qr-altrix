import { describe, expect, it } from 'vitest';
import { hostAndParents, normalizeUrl, parseFeed, urlsIn } from '@/lib/safety/threats';

describe('threat feeds', () => {
  it('normalises URLs the same way for the feed and for destinations', () => {
    expect(normalizeUrl('HTTPS://WWW.Evil.Example/Login/?a=1')).toEqual({ url: 'evil.example/login?a=1', host: 'evil.example' });
    expect(normalizeUrl('ftp://x.example/')).toBeNull();
    expect(normalizeUrl('not a url')).toBeNull();
  });
  it('a URL without a path lists the whole host; with a path only that URL (shared hosts stay usable)', () => {
    const entries = parseFeed('# comment\nhttp://bad.example/\nhttps://sites.google.com/view/fake-bank\n\nhttps://bad.example');
    expect(entries).toContainEqual({ kind: 'host', value: 'bad.example' });
    expect(entries).toContainEqual({ kind: 'url', value: 'sites.google.com/view/fake-bank' });
    expect(entries.filter((e) => e.value === 'bad.example')).toHaveLength(1);
  });
  it('parent domains are checked, never a bare top-level domain', () => {
    expect(hostAndParents('a.b.evil.co.uk')).toEqual(['a.b.evil.co.uk', 'b.evil.co.uk', 'evil.co.uk', 'co.uk']);
    expect(hostAndParents('evil.com')).toEqual(['evil.com']);
  });
  it('finds every link inside a hosted page', () => {
    expect(urlsIn({ url: 'https://a.example', links: [{ href: 'https://b.example' }, 'mailto:x'], title: 'hi' })).toEqual([
      'https://a.example',
      'https://b.example',
    ]);
  });
});

describe('feed sources', () => {
  it('URLhaus is used only with an Auth-Key; CSV lines are read', async () => {
    const { feeds } = await import('@/lib/safety/threats');
    expect(feeds({}).map((f) => f.source)).toEqual(['openphish']);
    expect(feeds({ URLHAUS_AUTH_KEY: 'abc123def456' }).map((f) => f.source)).toEqual(['openphish', 'urlhaus']);
    const csv = '# id,dateadded,url,url_status\n"1","2026-12-05","http://malware.example/x.exe","online","x"';
    expect(parseFeed(csv)).toEqual([{ kind: 'url', value: 'malware.example/x.exe' }]);
  });
});
