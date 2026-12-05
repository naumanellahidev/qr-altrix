'use client';

import * as React from 'react';
import { LogOut } from 'lucide-react';
import { FingerprintCircle } from '@/components/auth/app-sign-in';
import { Alert } from '@/components/ui/feedback';
import { autoPromptOnce, cancelled, isStandalone, isUnlocked, markUnlocked, savedPasskey, signInWithFingerprint } from '@/lib/device-lock';

/**
 * The installed app opens behind the fingerprint (as in the Resin Art admin app): signed in, with fingerprint
 * sign-in on this phone, each new opening asks for the fingerprint or face first. The page underneath keeps
 * whatever was being made (use-kept-work).
 */
export function AppLock({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const [locked, setLocked] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState('');

  React.useEffect(() => {
    const saved = savedPasskey();
    if (isStandalone() && saved && saved.email.toLowerCase() === email.toLowerCase() && !isUnlocked()) setLocked(true);
    else markUnlocked();
  }, [email]);

  const unlock = async () => {
    setBusy(true);
    setMsg('');
    try {
      await signInWithFingerprint();
      setLocked(false);
    } catch (e) {
      if (!cancelled(e)) setMsg(e instanceof Error ? e.message : String(e));
      if (!savedPasskey()) setLocked(false);
    } finally {
      setBusy(false);
    }
  };
  React.useEffect(() => {
    if (locked && autoPromptOnce()) void unlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked]);

  if (!locked) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Unlock" className="fixed inset-0 z-[100] grid place-items-center bg-background px-4">
      <div className="w-full max-w-sm space-y-2 text-center">
        <img src="/icon-192.png" alt="" className="mx-auto size-16 rounded-2xl" />
        <h1 className="font-display text-[24px] font-bold tracking-[-0.025em]">Welcome back</h1>
        <p className="break-all text-[13.5px] text-muted-foreground">{email}</p>
        <FingerprintCircle onClick={() => void unlock()} busy={busy} label="Unlock with fingerprint" />
        <p className="text-[13px] text-muted-foreground">Touch the button and use your fingerprint or face.</p>
        {msg ? <Alert tone="error">{msg}</Alert> : null}
        <button type="button" onClick={onSignOut} className="mx-auto inline-flex items-center gap-1.5 pt-2 text-[13px] font-medium text-primary hover:underline">
          <LogOut className="size-3.5" /> Sign out and use another way
        </button>
      </div>
    </div>
  );
}
