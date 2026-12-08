import type { Metadata } from 'next';
import Link from 'next/link';
import { env } from '@/lib/env';
import { getAuthContext } from '@/lib/auth';
import { SiteHeader } from '@/components/marketing/site-header';
import { SiteFooter } from '@/components/marketing/site-footer';
import { Faq } from '@/components/marketing/faq';
import { PageHeader } from '@/components/ui/page-header';
import { pageMeta } from '@/lib/seo/meta';
import { JsonLd } from '@/components/seo/json-ld';
import { breadcrumbSchema, faqSchema, graph } from '@/lib/seo/schema';
import { homeFaqs } from '@/lib/seo/faq';
import { getSettings, isDeveloperApiEnabled } from '@/lib/settings';
import { getContent } from '@/content';

export const metadata: Metadata = pageMeta({
  path: '/faq',
  title: 'QR Code FAQ',
  description:
    'Answers to the questions people ask most about QR ALTRIX: whether codes expire, what free actually covers, static versus dynamic codes, scan tracking and what happens to a printed code.',
});

export const dynamic = 'force-dynamic';

/**
 * /faq — the homepage FAQ as a page of its own.
 *
 * It exists because "/faq" is one of the handful of URLs people (and reviewers) type
 * directly, and because an anchor on the homepage cannot rank or be linked to on its own.
 * The questions come from the same single source as the homepage block, so the two can
 * never drift apart, and the FAQPage structured data is built from that same list.
 */
export default async function FaqPage() {
  const auth = await getAuthContext().catch(() => null);
  const settings = await getSettings().catch(() => null);
  const developerApi = Boolean(settings?.developerApiEnabled);

  const expiryEnabled = Boolean(settings?.expiryEnabled);
  const guestStaticDownload = settings?.allowGuestStaticDownload ?? env.allowGuestStaticDownload;
  const home = getContent('en').home;
  const faqs = homeFaqs({ expiryEnabled, guestStaticDownload, developerApi }, home);
  const base = env.appUrl.replace(/\/+$/, '');

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader signedIn={Boolean(auth)} showApi={developerApi} />

      <main className="flex-1">
        <div className="container pt-12">
          <PageHeader
            title="Frequently asked questions"
            description="The things people ask before they trust a free tool with something they are about to print."
          />
        </div>

        <Faq items={faqs} title={home.faqTitle} lead={home.faqLead} />

        <div className="container py-12">
          <p className="max-w-2xl text-[14px] leading-7 text-muted-foreground">
            Not covered here? The{' '}
            <Link className="underline" href="/answers">
              answers library
            </Link>{' '}
            goes into detail on individual QR code questions, the{' '}
            <Link className="underline" href="/support">
              support page
            </Link>{' '}
            troubleshoots codes that have stopped scanning, and you can always{' '}
            <Link className="underline" href="/contact">
              contact us
            </Link>{' '}
            directly.
          </p>
        </div>
      </main>

      <SiteFooter />
      <JsonLd
        data={graph(
          breadcrumbSchema(base, [{ name: 'FAQ', path: '/faq' }]),
          faqSchema(base, faqs),
        )}
      />
    </div>
  );
}
