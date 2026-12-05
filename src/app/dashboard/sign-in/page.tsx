import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { env } from '@/lib/env';
import { getAuthContext } from '@/lib/auth';
import { AppSignIn } from '@/components/auth/app-sign-in';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Sign-in for the dashboard (and the installed app, whose scope is /dashboard). */
export default async function DashboardSignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const query = await searchParams;
  const next = query.next && query.next.startsWith('/') && !query.next.startsWith('//') ? query.next : '/dashboard';
  const auth = await getAuthContext().catch(() => null);
  if (auth) redirect(next);

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-[24px] font-bold tracking-[-0.025em]">Welcome back</h1>
        <p className="text-[13.5px] text-muted-foreground">Log in to manage your codes and see your scans.</p>
      </div>
      <AppSignIn next={next} googleEnabled={env.google.enabled} />
    </div>
  );
}
