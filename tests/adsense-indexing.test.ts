import { describe, expect, it } from 'vitest';
import { pageMeta } from '@/lib/seo/meta';
import { ENGLISH_ROUTES, localizedRoutes } from '@/lib/seo/routes';
import { LOCALES_INDEXABLE, LOCALES_IN_SITEMAP } from '@/lib/seo/indexing';
import {
  ALWAYS_KEEP,
  IMPRESSIONS,
  MIN_KEPT,
  PRUNE_THIN_PAGES,
  isSeoDocIndexable,
  isSeoPathIndexable,
} from '@/lib/seo/thin-pages';
import { DEFAULT_LOCALE, PREFIXED_LOCALES, localePath } from '@/i18n/locales';

/**
 * Guards for the AdSense review changes (Dec 2026).
 *
 * The locale routes are being taken out of Google's index. The two ways to get that
 * wrong both damage the English pages we are trying to protect, so they are asserted
 * here rather than left to review:
 *
 *   1. canonicalising a noindexed locale page at its English twin — contradictory
 *      signals, and Google can carry the noindex across to the target;
 *   2. advertising hreflang alternates that point at noindexed URLs.
 *
 * These tests follow the flags, so flipping LOCALES_INDEXABLE back to true after
 * approval keeps them meaningful instead of failing.
 */
describe('locale indexing policy', () => {
  const path = '/qr-code-generator';
  const languages = [DEFAULT_LOCALE, ...PREFIXED_LOCALES];

  it('English is never noindexed, whatever the flag says', () => {
    const meta = pageMeta({ path, title: 'T', description: 'D', locale: DEFAULT_LOCALE, languages });
    expect(meta.robots).toBeUndefined();
  });

  it('every locale route follows the flag', () => {
    for (const locale of PREFIXED_LOCALES) {
      const meta = pageMeta({ path, title: 'T', description: 'D', locale, languages });
      if (LOCALES_INDEXABLE) {
        expect(meta.robots, `${locale} should be indexable`).toBeUndefined();
      } else {
        expect(meta.robots, `${locale} should be noindex`).toEqual({ index: false, follow: true });
      }
    }
  });

  it('keeps follow so internal links still pass while noindexed', () => {
    if (LOCALES_INDEXABLE) return;
    const meta = pageMeta({ path, title: 'T', description: 'D', locale: 'es', languages });
    expect(meta.robots).toMatchObject({ follow: true });
  });

  it('never canonicalises a locale page at its English twin', () => {
    for (const locale of PREFIXED_LOCALES) {
      const meta = pageMeta({ path, title: 'T', description: 'D', locale, languages });
      expect(meta.alternates?.canonical, `${locale} canonical must be self-referencing`).toBe(
        localePath(locale, path),
      );
      expect(meta.alternates?.canonical).not.toBe(path);
    }
  });

  it('suppresses hreflang while the locales are noindexed', () => {
    const meta = pageMeta({ path, title: 'T', description: 'D', locale: DEFAULT_LOCALE, languages });
    if (LOCALES_INDEXABLE) {
      expect(meta.alternates?.languages).toBeDefined();
    } else {
      expect(meta.alternates?.languages).toBeUndefined();
    }
  });

  it('phase 1 keeps locale URLs in the sitemap so Google can read the noindex', () => {
    // Removing them at the same time as adding noindex lowers crawl priority and delays
    // deindexing. LOCALES_IN_SITEMAP only goes false once Search Console confirms.
    if (!LOCALES_INDEXABLE) expect(LOCALES_IN_SITEMAP).toBe(true);
  });
});

describe('pages a reviewer types directly', () => {
  const paths = ENGLISH_ROUTES.map((route) => route.path);

  it.each(['/contact', '/faq', '/legal', '/about', '/support', '/legal/privacy', '/legal/terms'])(
    'publishes %s',
    (path) => {
      expect(paths).toContain(path);
    },
  );

  it('does not list a locale-prefixed URL among the English routes', () => {
    for (const path of paths) {
      expect(PREFIXED_LOCALES.some((code) => path.startsWith(`/${code}/`))).toBe(false);
    }
  });

  it('keeps the English route list and the localized list disjoint', () => {
    const localized = new Set(localizedRoutes().map((route) => route.path));
    for (const path of paths) expect(localized.has(path)).toBe(false);
  });
});

describe('thin-page pruning', () => {
  it('is a no-op until the Search Console data is in', () => {
    // PRUNE_THIN_PAGES guards the whole mechanism; with it off nothing is deindexed.
    if (!PRUNE_THIN_PAGES) {
      expect(isSeoDocIndexable('answers', 'anything-at-all')).toBe(true);
      expect(isSeoPathIndexable('/qr-code-for/anything-at-all')).toBe(true);
    }
  });

  it('never prunes a folder on thin evidence', () => {
    // If fewer than MIN_KEPT pages qualify, the whole folder stays indexed. A new page
    // has no impressions because nobody has seen it yet, not because it is bad.
    const qualifying = new Set([...IMPRESSIONS.answers, ...ALWAYS_KEEP.answers]);
    if (PRUNE_THIN_PAGES && qualifying.size < MIN_KEPT) {
      expect(isSeoDocIndexable('answers', 'a-slug-not-in-any-list')).toBe(true);
    }
    expect(MIN_KEPT).toBeGreaterThanOrEqual(25);
  });

  it('leaves folders outside the two templated ones alone', () => {
    expect(isSeoDocIndexable('guides', 'any-guide')).toBe(true);
    expect(isSeoPathIndexable('/legal/privacy')).toBe(true);
    expect(isSeoPathIndexable('/contact')).toBe(true);
  });
});
