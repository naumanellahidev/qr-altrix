import type { Metadata } from 'next';
import { getAuthContext } from '@/lib/auth';
import { SiteHeader } from '@/components/marketing/site-header';
import { SiteFooter } from '@/components/marketing/site-footer';
import { LegalDocument } from '@/components/marketing/legal-document';
import { pageMeta } from '@/lib/seo/meta';
import { isDeveloperApiEnabled } from '@/lib/settings';
import { SUPPORT_EMAIL } from '@/lib/contact';

export const metadata: Metadata = pageMeta({
  path: '/legal/durability',
  title: 'How long your QR codes last',
  description:
    'What QR ALTRIX promises about dynamic QR codes printed on cards, menus and packaging: no expiry, links never reused, what can stop a code, and how to take your codes with you.',
});

export const dynamic = 'force-dynamic';

/** The link promise (owner, 5 Dec 2026): shown before anyone prints a code. Plain, honest, short. */
export default async function DurabilityPage() {
  const auth = await getAuthContext().catch(() => null);
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader signedIn={Boolean(auth)} showApi={await isDeveloperApiEnabled()} />
      <main className="flex-1">
        <LegalDocument
          title="How long your QR codes last"
          updated="5 December 2026"
          intro="QR ALTRIX is free, with no paid plans. People print our codes on things they cannot reprint — invitations, packaging, menus, signs — so this page says exactly what you can rely on before you print."
          sections={[
            {
              heading: 'What we promise',
              body: [
                'Codes do not expire. There is no trial, no time limit and no scan limit that we set. A code stops only for one of the reasons listed below.',
                'A short link is never given to anyone else — not after you delete the code, not after you delete your account, not ever. Nobody can take over a code that is printed on your materials.',
                'We never delete codes or accounts for being inactive. A code nobody has scanned for years still works.',
                'Deleting a code is not final: you can restore it at any time from My QR codes › Deleted, and its link works again at once.',
                'Deleting your account takes 30 days. Your codes keep working until then, we email you twice, and signing in cancels it.',
              ],
            },
            {
              heading: 'What can stop a code',
              body: [
                'You pause or delete it, or set a schedule or a scan limit on it yourself.',
                'Your account is deleted at your request, 30 days after you ask.',
                'Abuse: a code that leads to phishing, malware or illegal content is switched off. Destinations are checked against public threat lists when you save a code and every day after. The owner gets an email with the reason, and people who scan it see that reason instead of a vague error.',
                'An outage: if our server is down, scans fail until it is back. We keep the redirect as simple as we can so it is the last thing to break.',
              ],
            },
            {
              heading: 'If QR ALTRIX ever shuts down',
              body: [
                'We would announce it on this site and by email to every account at least 90 days ahead, and keep codes redirecting for as long as we are able to.',
                'You can take everything with you at any time: My QR codes › Export gives every code with the exact link printed in it, where it points, when it was made and its scan history (CSV and JSON).',
                'For something that must outlive any service, print a static code instead — it holds the destination itself and needs no server. Or use your own domain (custom domains): then you can point the same printed link elsewhere yourself.',
              ],
            },
            {
              heading: 'Honest about free',
              body: [
                'We are a small service and we do not charge for this. That is why the promises above are kept simple: nothing that is printed should ever depend on us remembering a payment or an expiry date.',
                `Questions or a code that stopped working: ${SUPPORT_EMAIL}. Please include the short link printed under or inside your code.`,
              ],
            },
          ]}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
