import 'server-only';
import { promises as dns } from 'node:dns';
import { prisma } from '@/lib/db';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { logSecurity } from '@/lib/audit';
import { abuseDisabledEmail, safetyAlertEmail, sendMail } from '@/lib/mailer';
import { findThreats, refreshThreatFeeds, urlsIn, type ThreatHit } from './threats';

/**
 * The daily safety watch (owner, 5 Dec 2026), run from the hourly maintenance job:
 *  - feeds refreshed every hour;
 *  - once a day, every live dynamic code's destinations are checked again (a page can turn bad after it was saved);
 *    an exact listed URL switches the code off at once — every scan of it is a victim, and every scan risks our
 *    domain being blocklisted, which would kill every printed code — and the owner is emailed the reason and the fix;
 *    a listed host only opens an abuse report for review;
 *  - our own link domain is looked up in the feeds (a code someone reported) and in DNS blocklists; admins are alerted.
 */
const DAILY_KEY = 'safety.lastDaily';
const STATUS_KEY = 'safety.domainStatus';

async function admins(): Promise<string[]> {
  return (await prisma.user.findMany({ where: { isPlatformAdmin: true, isDisabled: false }, select: { email: true } })).map((u) => u.email);
}

async function alertAdmins(title: string, lines: string[]) {
  for (const to of await admins()) await sendMail(safetyAlertEmail(to, title, lines)).catch(() => undefined);
}

function reasonFor(hit: ThreatHit, when: Date): string {
  const list = hit.source === 'openphish' ? 'phishing' : 'malware';
  return `Its destination (${hit.url}) appeared on a public ${list} list (${hit.source}) on ${when.toUTCString().slice(0, 16)}. Point the code at a safe page and reply to the email to have it switched back on.`;
}

/** Switches one code off for a listed destination; the owner is told why and how to fix it. */
export async function disableForThreat(qrCodeId: string, hit: ThreatHit, now = new Date()): Promise<boolean> {
  const qr = await prisma.qRCode.findUnique({
    where: { id: qrCodeId },
    include: { workspace: { select: { id: true, owner: { select: { email: true } } } } },
  });
  if (!qr || qr.status === 'ADMIN_DISABLED' || qr.status === 'DELETED') return false;
  const reason = reasonFor(hit, now);
  await prisma.qRCode.update({ where: { id: qr.id }, data: { status: 'ADMIN_DISABLED', adminDisabledReason: reason } });
  await prisma.abuseReport.create({
    data: { qrCodeId: qr.id, reason: hit.source === 'openphish' ? 'phishing' : 'malware', details: `Automatic: ${hit.url} (${hit.match} match, ${hit.source})`, status: 'ACTIONED', resolution: 'Disabled automatically' },
  });
  await logSecurity({ type: 'ADMIN_ABUSE_DISABLE', workspaceId: qr.workspaceId, meta: { qrCodeId: qr.id, name: qr.name, automatic: true, url: hit.url, source: hit.source } });
  if (qr.workspace.owner?.email) await sendMail(abuseDisabledEmail(qr.workspace.owner.email, qr.name, reason)).catch(() => undefined);
  return true;
}

/** Live dynamic codes whose destinations are now listed. */
export async function rescanLiveCodes(now = new Date()): Promise<{ checked: number; disabled: number; reported: number }> {
  let checked = 0;
  let disabled = 0;
  let reported = 0;
  let cursor: string | undefined;
  for (;;) {
    const codes = await prisma.qRCode.findMany({
      where: { kind: 'DYNAMIC', status: { in: ['ACTIVE', 'PAUSED'] } },
      select: { id: true, name: true, content: true, destinations: { select: { url: true } } },
      orderBy: { id: 'asc' },
      take: 500,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    if (!codes.length) break;
    for (const qr of codes) {
      checked += 1;
      const urls = [...urlsIn(qr.content), ...qr.destinations.map((d) => d.url)];
      const hits = await findThreats(urls);
      const exact = hits.find((h) => h.match === 'url' || h.match === 'credentials');
      if (exact) {
        if (await disableForThreat(qr.id, exact, now)) disabled += 1;
      } else if (hits.length) {
        const open = await prisma.abuseReport.findFirst({ where: { qrCodeId: qr.id, status: { in: ['OPEN', 'REVIEWING'] } } });
        if (!open) {
          await prisma.abuseReport.create({
            data: { qrCodeId: qr.id, reason: 'phishing', details: `Automatic: the host of ${hits[0].url} is listed (${hits[0].source}). Please review.` },
          });
          reported += 1;
        }
      }
    }
    cursor = codes[codes.length - 1].id;
  }
  return { checked, disabled, reported };
}

function ownHosts(): string[] {
  const hosts = new Set<string>();
  for (const u of [env.appUrl, env.shortUrlBase]) {
    try {
      hosts.add(new URL(u).hostname.toLowerCase().replace(/^www\./, ''));
    } catch {
      /* not a URL */
    }
  }
  return [...hosts].filter((h) => h.includes('.') && h !== 'localhost');
}

/** Our own link domain inside the threat feeds: a listed link is one of our codes someone reported. */
export async function watchOwnDomainInFeeds(now = new Date()): Promise<string[]> {
  const notes: string[] = [];
  for (const host of ownHosts()) {
    const whole = await prisma.threatEntry.findFirst({ where: { kind: 'host', value: host } });
    if (whole) notes.push(`CRITICAL: the whole domain ${host} is on ${whole.source}.`);
    const listed = await prisma.threatEntry.findMany({ where: { kind: 'url', value: { startsWith: `${host}/` } }, take: 200 });
    for (const entry of listed) {
      const code = entry.value.slice(host.length + 1).split(/[/?]/).filter(Boolean).pop();
      const segs = entry.value.slice(host.length + 1).split('/');
      const key = segs.length >= 2 && ['q', 'r', 'p'].includes(segs[0]) ? segs[1].split('?')[0] : code;
      if (!key) continue;
      const qr = await prisma.qRCode.findFirst({
        where: { OR: [{ shortCode: key }, { slug: key, customDomainId: null }] },
        select: { id: true },
      });
      if (qr && (await disableForThreat(qr.id, { url: `https://${entry.value}`, match: 'url', source: entry.source }, now))) {
        notes.push(`Our link ${entry.value} is on ${entry.source}: code ${qr.id} switched off.`);
      } else if (!qr) {
        notes.push(`Our link ${entry.value} is on ${entry.source}, but no code matches it.`);
      }
    }
  }
  return notes;
}

type ListState = 'clean' | 'listed' | 'unknown';
/** DNS blocklists for domains: Spamhaus DBL and SURBL. Answers 127.255.255.x mean the lookup was refused (unknown). */
export async function checkDnsBlocklists(resolve: (name: string) => Promise<string[]> = (n) => dns.resolve4(n)) {
  const results: { host: string; list: string; state: ListState; answer?: string }[] = [];
  for (const host of ownHosts()) {
    for (const list of ['dbl.spamhaus.org', 'multi.surbl.org']) {
      try {
        const answer = (await resolve(`${host}.${list}`))[0] ?? '';
        const state: ListState = answer.startsWith('127.255.255.') || !answer.startsWith('127.') ? 'unknown' : 'listed';
        results.push({ host, list, state, answer });
      } catch (error) {
        const code = (error as { code?: string }).code;
        results.push({ host, list, state: code === 'ENOTFOUND' || code === 'ENODATA' ? 'clean' : 'unknown' });
      }
    }
  }
  return results;
}

/** Hourly from maintenance: feeds; once a day the rest. */
export async function runSafetyWatch(now = new Date()) {
  const feeds = await refreshThreatFeeds();
  const last = await prisma.systemSetting.findUnique({ where: { key: DAILY_KEY } });
  const lastAt = last ? new Date(String((last.value as { at?: string }).at ?? 0)).getTime() : 0;
  if (now.getTime() - lastAt < 23 * 3_600_000) return { feeds, daily: false };

  const rescan = await rescanLiveCodes(now);
  const own = await watchOwnDomainInFeeds(now);
  const dnsLists = await checkDnsBlocklists().catch(() => []);
  const listed = dnsLists.filter((r) => r.state === 'listed');
  await prisma.systemSetting.upsert({
    where: { key: STATUS_KEY },
    create: { key: STATUS_KEY, value: { checkedAt: now.toISOString(), feeds, rescan, own, dns: dnsLists } },
    update: { value: { checkedAt: now.toISOString(), feeds, rescan, own, dns: dnsLists } },
  });
  await prisma.systemSetting.upsert({ where: { key: DAILY_KEY }, create: { key: DAILY_KEY, value: { at: now.toISOString() } }, update: { value: { at: now.toISOString() } } });

  const lines = [
    ...own,
    ...listed.map((r) => `CRITICAL: ${r.host} is listed on ${r.list} (${r.answer}). Every printed code is at risk — request delisting now.`),
    ...(rescan.disabled ? [`${rescan.disabled} code(s) switched off: destination on a phishing/malware list.`] : []),
    ...(rescan.reported ? [`${rescan.reported} code(s) need review: destination host listed.`] : []),
  ];
  if (lines.length) await alertAdmins(listed.length || own.some((l) => l.startsWith('CRITICAL')) ? 'Domain reputation problem' : 'Daily safety check found something', lines);
  logger.info('safety watch', { feeds, rescan, own: own.length, dnsListed: listed.length });
  return { feeds, daily: true, rescan, own, dns: dnsLists };
}
