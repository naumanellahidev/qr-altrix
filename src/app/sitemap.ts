import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';
import { ENGLISH_ROUTES, localizedRoutes } from '@/lib/seo/routes';
import { PUBLISHED_LOCALES } from '@/content';
import { DEFAULT_LOCALE, localePath } from '@/i18n/locales';
import { isDeveloperApiEnabled } from '@/lib/settings';
import { seoGate } from '@/lib/seo/gate';
import { LOCALES_INDEXABLE, LOCALES_IN_SITEMAP } from '@/lib/seo/indexing';
import { isSeoPathIndexable } from '@/lib/seo/thin-pages';
import { allSeoDocs, seoPath } from '@/content/seo';

// Generated per request: APP_URL is configured at runtime, not at build time.
export const dynamic = 'force-dynamic';

/**
 * The indexable public pages, from the registry in lib/seo/routes.ts.
 *
 * - Translated pages appear once per published language, each listing every language
 *   version (and x-default) as xhtml:link alternates, matching the page's hreflang tags.
 * - URLs are the exact canonical URLs; <lastmod> is the real content date.
 * - No <changefreq> or <priority>: Google ignores both.
 * - Sign-in, password and account pages are left out on purpose; they are noindex.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // The API guide is listed only while a platform admin has the developer API switched on.
  const [developerApiEnabled, gate] = await Promise.all([isDeveloperApiEnabled(), seoGate()]);
  const allSeo = new Set(allSeoDocs().map((doc) => seoPath(doc.kind, doc.slug)));
  const liveSeo = new Set(allSeoDocs(gate).map((doc) => seoPath(doc.kind, doc.slug)));
  const base = env.appUrl.replace(/\/+$/, '');
  const abs = (path: string) => (path === '/' ? `${base}/` : `${base}${path}`);
  const date = (updated: string) => new Date(`${updated}T00:00:00Z`);

  // Which languages this sitemap lists. While the translations are being taken out of
  // the index we keep listing them on purpose (LOCALES_IN_SITEMAP), because Google has to
  // fetch a page to see its noindex tag — dropping the URLs first would slow that down.
  // Once Search Console reports them as excluded, LOCALES_IN_SITEMAP goes false and the
  // sitemap shrinks to the English URLs only. See lib/seo/indexing.ts.
  const sitemapLocales = LOCALES_IN_SITEMAP ? PUBLISHED_LOCALES : [DEFAULT_LOCALE];

  // xhtml:link alternates only while the translations are indexable — they must mirror
  // the hreflang tags on the pages, and those are suppressed too.
  const withAlternates = LOCALES_INDEXABLE && sitemapLocales.length > 1;

  const translated = localizedRoutes().flatMap((route) =>
    sitemapLocales.map((locale) => ({
      url: abs(localePath(locale, route.path)),
      lastModified: date(route.updated),
      ...(withAlternates
        ? {
            alternates: {
              languages: {
                ...Object.fromEntries(sitemapLocales.map((code) => [code, abs(localePath(code, route.path))])),
                'x-default': abs(localePath(DEFAULT_LOCALE, route.path)),
              },
            },
          }
        : {}),
    })),
  );

  const english = ENGLISH_ROUTES.filter((route) => (developerApiEnabled || route.path !== '/developers') && (!allSeo.has(route.path) || liveSeo.has(route.path)) && isSeoPathIndexable(route.path)).map((route) => ({
    url: abs(route.path),
    lastModified: date(route.updated),
  }));
  return [...translated, ...english];
}
