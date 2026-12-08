import type { SeoKind } from '@/content/seo/types';

/**
 * Index policy for the two large templated folders, /answers/* (43 pages) and
 * /qr-code-for/* (50 pages).
 *
 * Together with the hubs these are 95 of our 168 English URLs, all built from three
 * templates. Even after the translated locales are deindexed, that density is the second
 * thing an AdSense reviewer sees — a lot of pages, very similar to each other, carrying
 * almost no search traffic (10 clicks in 90 days across the whole site).
 *
 * The fix is not deletion. Every page stays live, linked and usable. The low-value ones
 * simply stop asking to be indexed, so what Google does index is the part we can defend.
 *
 * ── Turning this on ────────────────────────────────────────────────────────────────
 *
 * It is OFF by default and does nothing until real data is in. To enable it:
 *
 *   1. Search Console → property sc-domain:qraltrix.co.uk → Performance → Pages,
 *      last 3 months, export. Keep every page with at least 1 impression.
 *   2. Put those slugs in IMPRESSIONS below (slug only, not the full URL).
 *   3. Add the pages you want kept on judgement rather than data to ALWAYS_KEEP —
 *      the ten or so highest-intent ones per folder.
 *   4. Set PRUNE_THIN_PAGES = true.
 *
 * ── The safety floor ───────────────────────────────────────────────────────────────
 *
 * A brand-new page has no impressions because nobody has had the chance to see it, not
 * because it is bad. With 10 clicks in 90 days the impression list may be very short, so
 * MIN_KEPT stops the rule from gutting a folder on thin evidence: if a folder would keep
 * fewer than MIN_KEPT pages, the whole folder stays indexed and nothing changes. Raise
 * the keep lists rather than lowering this number.
 */

/** Master switch. Leave false until IMPRESSIONS is populated from a real export. */
export const PRUNE_THIN_PAGES = false;

/** Never prune a folder below this many indexed pages. */
export const MIN_KEPT = 25;

type PrunedKind = Extract<SeoKind, 'answers' | 'for'>;

const PRUNED_KINDS: PrunedKind[] = ['answers', 'for'];

/** Slugs with at least one impression in the last 90 days (from the GSC export). */
export const IMPRESSIONS: Record<PrunedKind, string[]> = {
  answers: [],
  for: [],
};

/** Slugs kept indexed on judgement, whatever the data says. */
export const ALWAYS_KEEP: Record<PrunedKind, string[]> = {
  answers: [],
  for: [],
};

function isPrunedKind(kind: SeoKind): kind is PrunedKind {
  return (PRUNED_KINDS as SeoKind[]).includes(kind);
}

/** The slugs that stay indexed in a folder, or null when the whole folder stays. */
function keptSlugs(kind: PrunedKind): Set<string> | null {
  const kept = new Set([...IMPRESSIONS[kind], ...ALWAYS_KEEP[kind]]);
  return kept.size < MIN_KEPT ? null : kept;
}

/**
 * Whether one templated page should be indexed. True for everything while the switch is
 * off, for every folder we do not prune, and for any folder where the evidence is too
 * thin to act on.
 */
export function isSeoDocIndexable(kind: SeoKind, slug: string): boolean {
  if (!PRUNE_THIN_PAGES || !isPrunedKind(kind)) return true;
  const kept = keptSlugs(kind);
  return kept === null || kept.has(slug);
}

/** Same decision from a path, for the sitemap: '/answers/do-qr-codes-expire'. */
export function isSeoPathIndexable(path: string): boolean {
  if (!PRUNE_THIN_PAGES) return true;
  const match = /^\/(answers|qr-code-for)\/(.+)$/.exec(path);
  if (!match) return true;
  const kind: PrunedKind = match[1] === 'answers' ? 'answers' : 'for';
  return isSeoDocIndexable(kind, match[2]);
}
