import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';

/**
 * Destination screening (owner, 5 Dec 2026). A free service with editable redirects is a phishing magnet, and if our
 * link domain gets blocklisted every printed code dies at once. So every destination is checked against public threat
 * feeds when a code is saved, on every edit, and daily for live codes. The feeds are downloaded to our own database
 * (no per-scan or per-save call to anyone, no cost): URLhaus (abuse.ch, malware URLs) and OpenPhish (phishing URLs).
 */
/** OpenPhish needs nothing; URLhaus needs a free Auth-Key since 21 Oct 2026 (env URLHAUS_AUTH_KEY, auth.abuse.ch). */
export function feeds(env: Record<string, string | undefined> = process.env): { source: string; url: string }[] {
  const list = [{ source: 'openphish', url: 'https://openphish.com/feed.txt' }];
  const key = (env.URLHAUS_AUTH_KEY ?? '').trim();
  if (/^[\w-]{8,200}$/.test(key)) {
    list.push({ source: 'urlhaus', url: `https://urlhaus-api.abuse.ch/v2/files/exports/${key}/recent.csv` });
  }
  return list;
}

/** Entries not seen in a feed for this long are dropped (sites get cleaned up). */
const STALE_DAYS = 3;

/** host + path (+ query), lowercased, no scheme, no trailing slash; null when not an http(s) URL. */
export function normalizeUrl(raw: string): { url: string; host: string } | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  const path = (u.pathname || '/').replace(/\/+$/, '') || '';
  return { url: `${host}${path}${u.search}`.toLowerCase(), host };
}

/** A host and its parent domains (a.b.evil.com -> a.b.evil.com, b.evil.com, evil.com), never a bare TLD. */
export function hostAndParents(host: string): string[] {
  const parts = host.split('.');
  const out: string[] = [];
  for (let i = 0; i < parts.length - 1; i += 1) out.push(parts.slice(i).join('.'));
  return out;
}

/** Feed lines -> entries: a URL with no path lists the whole host; otherwise the URL itself. */
export function parseFeed(text: string): { kind: 'url' | 'host'; value: string }[] {
  const out = new Map<string, { kind: 'url' | 'host'; value: string }>();
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    // plain lists hold one URL per line; CSV exports (URLhaus) hold it in a quoted column
    const found = /^https?:\/\/\S+$/i.test(t) ? t : /"(https?:\/\/[^"]+)"/i.exec(t)?.[1];
    if (!found) continue;
    const n = normalizeUrl(found);
    if (!n) continue;
    const pathless = n.url === n.host;
    const entry = pathless ? { kind: 'host' as const, value: n.host } : { kind: 'url' as const, value: n.url };
    out.set(`${entry.kind}:${entry.value}`, entry);
  }
  return [...out.values()];
}

/** Every http(s) address inside a code's content (destination, buttons, links on hosted pages). */
export function urlsIn(value: unknown, found: string[] = []): string[] {
  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value.trim())) found.push(value.trim());
  } else if (Array.isArray(value)) {
    for (const v of value) urlsIn(v, found);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) urlsIn(v, found);
  }
  return found;
}

export interface ThreatHit {
  url: string;
  match: 'url' | 'host' | 'credentials';
  source: string;
}

/** Checks addresses against the stored feeds (and one trick: a user name in the URL, as in https://bank.com@evil.io). */
export async function findThreats(urls: string[]): Promise<ThreatHit[]> {
  const hits: ThreatHit[] = [];
  const keyed: { raw: string; url: string; hosts: string[] }[] = [];
  for (const raw of urls) {
    try {
      if (new URL(raw).username) {
        hits.push({ url: raw, match: 'credentials', source: 'rule' });
        continue;
      }
    } catch {
      continue;
    }
    const n = normalizeUrl(raw);
    if (n) keyed.push({ raw, url: n.url, hosts: hostAndParents(n.host) });
  }
  if (!keyed.length) return hits;
  const urlValues = keyed.map((k) => k.url);
  const hostValues = [...new Set(keyed.flatMap((k) => k.hosts))];
  const rows = await prisma.threatEntry.findMany({
    where: {
      OR: [
        { kind: 'url', value: { in: urlValues } },
        { kind: 'host', value: { in: hostValues } },
      ],
    },
    select: { kind: true, value: true, source: true },
  });
  for (const k of keyed) {
    const byUrl = rows.find((r) => r.kind === 'url' && r.value === k.url);
    const byHost = rows.find((r) => r.kind === 'host' && k.hosts.includes(r.value));
    if (byUrl) hits.push({ url: k.raw, match: 'url', source: byUrl.source });
    else if (byHost) hits.push({ url: k.raw, match: 'host', source: byHost.source });
  }
  return hits;
}

/** Downloads the feeds into ThreatEntry; returns entries stored per source. A failed feed keeps its old entries. */
export async function refreshThreatFeeds(fetcher: typeof fetch = fetch): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const feed of feeds()) {
    try {
      const res = await fetcher(feed.url, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'QR-ALTRIX-safety/1.0' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const entries = parseFeed(await res.text());
      for (let i = 0; i < entries.length; i += 1000) {
        const batch = entries.slice(i, i + 1000);
        await prisma.$executeRaw`
          INSERT INTO "ThreatEntry" ("id", "kind", "value", "source", "lastSeen")
          VALUES ${Prisma.join(batch.map((e) => Prisma.sql`(md5(${e.kind} || ':' || ${e.value}), ${e.kind}, ${e.value}, ${feed.source}, now())`))}
          ON CONFLICT ("kind", "value") DO UPDATE SET "lastSeen" = now(), "source" = EXCLUDED."source"`;
      }
      counts[feed.source] = entries.length;
    } catch (error) {
      logger.warn('threat feed refresh failed', { source: feed.source, error: (error as Error).message });
    }
  }
  await prisma.threatEntry.deleteMany({ where: { lastSeen: { lt: new Date(Date.now() - STALE_DAYS * 86_400_000) } } });
  return counts;
}

/** Thrown into the save path: the destination may not be used. */
export function threatMessage(hit: ThreatHit): string {
  if (hit.match === 'credentials') {
    return 'Links with a user name before the address (like https://bank.com@other.site) are used to trick people, so they cannot be used.';
  }
  return `This address is on a public list of ${hit.source === 'openphish' ? 'phishing' : 'malware'} sites, so it cannot be used. If you think that is a mistake, contact support.`;
}
