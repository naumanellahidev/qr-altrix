'use client';

import * as React from 'react';
import type { Role } from '@prisma/client';
import { Sidebar } from '@/components/dashboard/sidebar';
import { Topbar } from '@/components/dashboard/topbar';
import { Alert } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { ResendVerification } from '@/components/auth/resend-verification';
import { TabBar, useServiceWorker } from '@/components/pwa/app-pwa';
import { AppLock } from '@/components/pwa/app-lock';
import { signOutHere } from '@/lib/sign-out';

export interface DashboardShellProps {
  user: { name: string | null; email: string; isPlatformAdmin: boolean; emailVerified: boolean; deletionDueAt?: string | null };
  workspace: { id: string; name: string; role: Role };
  workspaces: { id: string; name: string; role: Role }[];
  codeCount: number;
  expiryEnabled?: boolean;
  developerApiEnabled?: boolean;
  maintenanceNote?: string | null;
  /** Platform setting: unverified accounts cannot create dynamic codes until they confirm. */
  emailVerificationRequired?: boolean;
  children: React.ReactNode;
}

/** Client wrapper that owns the mobile drawer state for the dashboard chrome. */
export function DashboardShell({
  user,
  workspace,
  workspaces,
  codeCount,
  expiryEnabled,
  developerApiEnabled,
  maintenanceNote,
  emailVerificationRequired,
  children,
}: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  useServiceWorker();
  useKeepSessionWhileActive();

  return (
    <div className="flex min-h-dvh bg-background [--tabbar-space:calc(88px+env(safe-area-inset-bottom))] lg:[--tabbar-space:0px]">
      <Sidebar
        role={workspace.role}
        isPlatformAdmin={user.isPlatformAdmin}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        codeCount={codeCount}
        expiryEnabled={expiryEnabled}
        developerApiEnabled={developerApiEnabled}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          user={user}
          workspace={workspace}
          workspaces={workspaces}
          onOpenSidebar={() => setSidebarOpen(true)}
        />

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-[calc(var(--tabbar-space)+1.5rem)] pt-6 sm:px-6 sm:pt-8 lg:pb-8">
          {user.deletionDueAt ? (
            <Alert
              tone="error"
              title={`Your account will be deleted on ${new Date(user.deletionDueAt).toUTCString().slice(0, 16)}`}
              className="mb-5"
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const res = await fetch('/api/account', { method: 'POST' });
                    if (res.ok) window.location.reload();
                  }}
                >
                  Keep my account
                </Button>
              }
            >
              Your codes keep working until then. Keep the account to cancel, or export your codes first (My QR codes › Export).
            </Alert>
          ) : null}
          {maintenanceNote ? (
            <Alert tone="warning" title="Notice from your administrator" className="mb-5">
              {maintenanceNote}
            </Alert>
          ) : null}
          {emailVerificationRequired && !user.emailVerified && !user.isPlatformAdmin ? (
            <Alert
              tone="info"
              title="Confirm your email to unlock dynamic QR codes"
              className="mb-5"
              action={<ResendVerification variant="outline" />}
            >
              We sent a link to <span className="break-all font-medium text-foreground">{user.email}</span>. Static
              codes work already; dynamic codes open up once you click it.
            </Alert>
          ) : null}
          {children}
        </main>
      </div>
      <TabBar onMenu={() => setSidebarOpen(true)} />
      <AppLock
        email={user.email}
        onSignOut={() => {
          void signOutHere().then(() => window.location.assign('/dashboard/sign-in'));
        }}
      />
    </div>
  );
}

/**
 * While someone is really working (tapping, typing) the session stays alive, at most one light call every 10 minutes;
 * an app left alone still signs out after the admin's idle time-out (owner, 5 Dec 2026).
 */
function useKeepSessionWhileActive() {
  React.useEffect(() => {
    let last = Date.now();
    const onActivity = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 10 * 60_000) return;
      last = Date.now();
      void fetch('/api/auth/ping', { cache: 'no-store' }).catch(() => undefined);
    };
    const events = ['pointerdown', 'keydown', 'input'] as const;
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, onActivity));
  }, []);
}
