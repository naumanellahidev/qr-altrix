/**
 * Search-index policy for the 15 translated locale routes.
 *
 * Why this exists: of the URLs we publish, ~750 are machine-translated copies of ~50
 * English pages (15 locales). Each returned `index, follow` with its own canonical, so
 * Google treated every one as a separate page — the exact profile AdSense's
 * scaled-content policy targets, and the most likely cause of our rejections on
 * 19 Nov 2026 and 6 Dec 2026.
 *
 * Nothing is deleted. The locale pages stay live, linked and usable; only their index
 * status changes, and it changes back by flipping one flag.
 *
 * ── How to use these two flags ──────────────────────────────────────────────────────
 *
 * NOW (deindexing):
 *   LOCALES_INDEXABLE  = false   locale routes emit `noindex, follow`
 *   LOCALES_IN_SITEMAP = true    locale URLs STAY in sitemap.xml
 *
 *   Keeping them in the sitemap is deliberate and is the part that is easy to get
 *   wrong. Google has to fetch a page to see its `noindex` tag. Dropping the URLs from
 *   the sitemap at the same time lowers their crawl priority, which delays the very
 *   deindexing we are asking for. So we leave them discoverable until Google has
 *   actually processed the tag.
 *
 * LATER (once Search Console → Pages reports them as "Excluded by 'noindex'",
 *        typically 2-6 weeks, when indexed pages fall from ~835 toward ~170):
 *   LOCALES_IN_SITEMAP = false   sitemap drops to the English URLs only
 *
 * AFTER ADSENSE APPROVAL (restoring translations):
 *   LOCALES_INDEXABLE  = true
 *   LOCALES_IN_SITEMAP = true
 *
 * ── What deliberately does NOT happen here ──────────────────────────────────────────
 *
 * 1. Canonicals are left alone. A locale page keeps its own self-canonical. Pointing a
 *    `noindex` page's canonical at the English equivalent sends Google two contradictory
 *    instructions ("don't index me" + "treat me as that page"), and Google can carry the
 *    noindex across to the canonical target — which would deindex the English pages this
 *    whole exercise is meant to protect.
 *
 * 2. hreflang is suppressed while the locales are noindexed. hreflang has to be
 *    reciprocal and point at indexable URLs; advertising noindexed alternates is another
 *    conflicting signal and shows up as errors in Search Console. It comes back
 *    automatically with LOCALES_INDEXABLE.
 *
 * 3. robots.txt is untouched. Googlebot must be allowed to fetch these pages, otherwise
 *    it can never read the noindex tag.
 */

/** False while the translated routes are being taken out of Google's index. */
export const LOCALES_INDEXABLE = false;

/** Phase 2 switch: keep locale URLs in sitemap.xml until Google has seen the noindex. */
export const LOCALES_IN_SITEMAP = true;
