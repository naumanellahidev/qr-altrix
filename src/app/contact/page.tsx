import type { Metadata } from 'next';
import Link from 'next/link';
import { Flag, LifeBuoy, Mail, MessageCircle, Phone, Scale } from 'lucide-react';
import { env } from '@/lib/env';
import { getAuthContext } from '@/lib/auth';
import { SiteHeader } from '@/components/marketing/site-header';
import { SiteFooter } from '@/components/marketing/site-footer';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageHeader, SectionHeader } from '@/components/ui/page-header';
import { pageMeta } from '@/lib/seo/meta';
import { JsonLd } from '@/components/seo/json-ld';
import { breadcrumbSchema, graph } from '@/lib/seo/schema';
import { isDeveloperApiEnabled } from '@/lib/settings';
import {
  HELP_EMAIL,
  INFO_EMAIL,
  SUPPORT_EMAIL,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_SMS,
  SUPPORT_TEL,
  supportWhatsApp,
} from '@/lib/contact';

export const metadata: Metadata = pageMeta({
  path: '/contact',
  title: 'Contact QR ALTRIX',
  description:
    'Reach the people who run QR ALTRIX: email, WhatsApp, SMS and phone, which mailbox to use for what, how quickly we reply, and where to send legal or abuse notices.',
});

export const dynamic = 'force-dynamic';

/**
 * /contact — who we are and how to reach a person.
 *
 * Deliberately NOT a copy of /support. That page troubleshoots codes; this one answers
 * "who runs this and how do I reach them", which is what a reviewer, a journalist or
 * someone sending a legal notice is looking for.
 */
export default async function ContactPage() {
  const auth = await getAuthContext().catch(() => null);

  const mailboxes = [
    {
      email: SUPPORT_EMAIL,
      title: 'Accounts, codes, privacy and legal',
      body: 'A code that stopped working, a login you cannot get back into, a data request, or a legal notice. This is the mailbox to use if you are unsure.',
    },
    {
      email: HELP_EMAIL,
      title: 'How-to questions',
      body: 'How to set a code up, which type to pick, printing and sizing, custom domains, bulk generation.',
    },
    {
      email: INFO_EMAIL,
      title: 'Everything else',
      body: 'Press, partnerships, self-hosting questions and anything that does not fit the two above.',
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader signedIn={Boolean(auth)} showApi={await isDeveloperApiEnabled()} />

      <main className="container flex-1 py-12">
        <PageHeader
          title="Contact us"
          description="QR ALTRIX is run by a small team. Every address below is a real mailbox that a person reads."
        />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1.1fr]">
          <div className="space-y-4">
            <Card className="p-5">
              <SectionHeader title="Talk to us now" description="The fastest routes, in order." />
              <div className="space-y-2">
                <Button asChild variant="brand" className="w-full justify-start">
                  <a href={supportWhatsApp('Hi, I have a question about QR ALTRIX.')} target="_blank" rel="noopener noreferrer">
                    <MessageCircle /> WhatsApp {SUPPORT_PHONE_DISPLAY}
                  </a>
                </Button>
                <Button asChild variant="outline" className="w-full justify-start">
                  <a href={`mailto:${SUPPORT_EMAIL}?subject=QR%20ALTRIX`}>
                    <Mail /> Email {SUPPORT_EMAIL}
                  </a>
                </Button>
                <Button asChild variant="outline" className="w-full justify-start">
                  <a href={SUPPORT_TEL}>
                    <Phone /> Call {SUPPORT_PHONE_DISPLAY}
                  </a>
                </Button>
                <Button asChild variant="outline" className="w-full justify-start">
                  <a href={SUPPORT_SMS}>
                    <MessageCircle /> Text {SUPPORT_PHONE_DISPLAY}
                  </a>
                </Button>
              </div>
              <p className="mt-3 px-1 text-[12.5px] leading-5 text-muted-foreground">
                The same number takes calls, SMS and WhatsApp. We usually reply to email within one working day, and to
                WhatsApp sooner. If something you printed has stopped scanning, say so in the first line — those go to
                the front of the queue.
              </p>
            </Card>

            <Card className="p-5">
              <SectionHeader title="Other routes" />
              <div className="space-y-2">
                <Button asChild variant="outline" className="w-full justify-start">
                  <Link href="/support">
                    <LifeBuoy /> Help with a QR code that is not working
                  </Link>
                </Button>
                <Button asChild variant="outline" className="w-full justify-start">
                  <Link href="/report-abuse">
                    <Flag /> Report a harmful or fraudulent QR code
                  </Link>
                </Button>
                <Button asChild variant="outline" className="w-full justify-start">
                  <Link href="/legal">
                    <Scale /> Terms, privacy and the durability promise
                  </Link>
                </Button>
              </div>
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="p-5">
              <SectionHeader title="Which mailbox" description="Writing to the right one gets a faster answer." />
              <ul className="space-y-4">
                {mailboxes.map((box) => (
                  <li key={box.email} className="space-y-1">
                    <a className="text-[14px] font-semibold underline" href={`mailto:${box.email}`}>
                      {box.email}
                    </a>
                    <p className="text-[13px] font-medium">{box.title}</p>
                    <p className="text-[13px] leading-6 text-muted-foreground">{box.body}</p>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="p-5">
              <SectionHeader title="Abuse and legal notices" />
              <p className="text-[13px] leading-6 text-muted-foreground">
                To report a QR code used for phishing, malware or fraud, use the{' '}
                <Link className="underline" href="/report-abuse">
                  abuse report form
                </Link>{' '}
                — it reaches the review queue directly and is the quickest way to get a code suspended. Include the full
                short link. Copyright, data protection and other legal notices go to{' '}
                <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>
                  {SUPPORT_EMAIL}
                </a>
                .
              </p>
            </Card>
          </div>
        </div>
      </main>

      <SiteFooter />
      <JsonLd data={graph(breadcrumbSchema(env.appUrl.replace(/\/+$/, ''), [{ name: 'Contact', path: '/contact' }]))} />
    </div>
  );
}
