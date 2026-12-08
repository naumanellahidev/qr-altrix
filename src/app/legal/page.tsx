import type { Metadata } from 'next';
import Link from 'next/link';
import { FileText, Infinity as InfinityIcon, ShieldCheck } from 'lucide-react';
import { env } from '@/lib/env';
import { getAuthContext } from '@/lib/auth';
import { SiteHeader } from '@/components/marketing/site-header';
import { SiteFooter } from '@/components/marketing/site-footer';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { pageMeta } from '@/lib/seo/meta';
import { JsonLd } from '@/components/seo/json-ld';
import { breadcrumbSchema, graph } from '@/lib/seo/schema';
import { isDeveloperApiEnabled } from '@/lib/settings';
import { SUPPORT_EMAIL } from '@/lib/contact';

export const metadata: Metadata = pageMeta({
  path: '/legal',
  title: 'Legal',
  description:
    'The three documents that govern QR ALTRIX: the terms of service, the privacy and cookie policy, and the link durability promise that says how long your printed QR codes keep working.',
});

export const dynamic = 'force-dynamic';

const DOCUMENTS = [
  {
    href: '/legal/terms',
    icon: FileText,
    title: 'Terms of service',
    description:
      'The agreement between you and QR ALTRIX: what you may publish behind a QR code, what we may remove, and the limits of what a free service can promise.',
  },
  {
    href: '/legal/privacy',
    icon: ShieldCheck,
    title: 'Privacy & cookie policy',
    description:
      'What we store when you create a code and when someone scans it, how long we keep it, which cookies are set, and how to ask for your data or its deletion.',
  },
  {
    href: '/legal/durability',
    icon: InfinityIcon,
    title: 'Link durability promise',
    description:
      'What we commit to before you print anything: codes do not expire, a short link is never re-issued to someone else, and what can legitimately stop a code working.',
  },
];

/** /legal — an index of the governing documents, for anyone who types the folder directly. */
export default async function LegalIndexPage() {
  const auth = await getAuthContext().catch(() => null);
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader signedIn={Boolean(auth)} showApi={await isDeveloperApiEnabled()} />

      <main className="container flex-1 py-12">
        <PageHeader
          title="Legal"
          description="Three short documents, written to be read rather than skipped."
        />

        <div className="grid max-w-3xl grid-cols-1 gap-4">
          {DOCUMENTS.map((doc) => (
            <Card key={doc.href} className="p-5">
              <Link href={doc.href} className="group flex items-start gap-4">
                <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-muted-foreground">
                  <doc.icon className="size-4" aria-hidden />
                </span>
                <span className="space-y-1.5">
                  <span className="block text-[15px] font-semibold transition-colors group-hover:text-primary">
                    {doc.title}
                  </span>
                  <span className="block text-[13.5px] leading-6 text-muted-foreground">{doc.description}</span>
                </span>
              </Link>
            </Card>
          ))}
        </div>

        <p className="mt-8 max-w-3xl text-[13.5px] leading-6 text-muted-foreground">
          Questions about any of these, a data request, or a legal notice:{' '}
          <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>
          . Full contact details are on the{' '}
          <Link className="underline" href="/contact">
            contact page
          </Link>
          .
        </p>
      </main>

      <SiteFooter />
      <JsonLd data={graph(breadcrumbSchema(env.appUrl.replace(/\/+$/, ''), [{ name: 'Legal', path: '/legal' }]))} />
    </div>
  );
}
