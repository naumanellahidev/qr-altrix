'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Fingerprint, KeyRound, Loader2, Mail, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Alert } from '@/components/ui/feedback';
import { AuthForm } from '@/components/auth/auth-form';
import { GoogleIcon } from '@/components/auth/google-icon';
import { useServiceWorker } from '@/components/pwa/app-pwa';
import {
  autoPromptOnce,
  canUseFingerprint,
  cancelled,
  forgetPasskey,
  isStandalone,
  savedPasskey,
  setUpFingerprint,
  signInWithFingerprint,
} from '@/lib/device-lock';

/** The big round fingerprint button (sign-in page and the app lock). */
export function FingerprintCircle({ onClick, busy, label }: { onClick: () => void; busy: boolean; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={label}
      className="mx-auto my-3 grid size-[104px] place-items-center rounded-full bg-primary-soft text-primary shadow-[0_0_0_8px_hsl(var(--primary)/0.06),0_18px_40px_-18px_hsl(var(--primary)/0.8)] transition-transform active:scale-95 disabled:opacity-70"
    >
      {busy ? <Loader2 className="size-12 animate-spin" /> : <Fingerprint className="size-14" strokeWidth={1.5} />}
    </button>
  );
}

type Step = 'unlock' | 'email' | 'code' | 'password' | 'setup';

/**
 * Sign-in in the installed app (the website keeps the usual form), as in the Resin Art admin app (owner, 5 Dec 2026):
 * - a device with fingerprint sign-in opens straight to it, and the prompt appears by itself;
 * - otherwise: email -> 6-digit code (or password / Google) -> offer to turn on the fingerprint.
 */
export function AppSignIn({ next, googleEnabled }: { next: string; googleEnabled: boolean }) {
  const router = useRouter();
  const [saved, setSaved] = React.useState<ReturnType<typeof savedPasskey>>(null);
  // The website keeps its usual sign-in form; the installed app gets this one (owner, 5 Dec 2026).
  const [app, setApp] = React.useState(false);
  const [step, setStep] = React.useState<Step>('email');
  const [email, setEmail] = React.useState('');
  const [code, setCode] = React.useState('');
  const [totp, setTotp] = React.useState('');
  const [needsTotp, setNeedsTotp] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState('');
  const [fpOk, setFpOk] = React.useState(false);
  useServiceWorker();

  // Device storage is read after the first render (the server renders the email step).
  React.useEffect(() => {
    if (!isStandalone()) return;
    setApp(true);
    const s = savedPasskey();
    setSaved(s);
    if (s) {
      setEmail(s.email);
      setStep('unlock');
    }
    void canUseFingerprint().then(setFpOk);
  }, []);

  const go = () => {
    router.push(next);
    router.refresh();
  };
  const signedIn = () => {
    setMsg('');
    if (fpOk && !savedPasskey()) setStep('setup');
    else go();
  };
  const fail = (e: unknown) => {
    if (!cancelled(e)) setMsg(e instanceof Error ? e.message : String(e));
  };

  const unlock = async () => {
    setBusy(true);
    setMsg('');
    try {
      await signInWithFingerprint();
      go();
    } catch (e) {
      fail(e);
      if (!savedPasskey()) {
        setSaved(null);
        setStep('email');
      }
    } finally {
      setBusy(false);
    }
  };
  React.useEffect(() => {
    if (step === 'unlock' && saved && autoPromptOnce()) void unlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, saved]);

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setMsg('Type your email address.');
    setBusy(true);
    setMsg('');
    try {
      const res = await fetch('/api/auth/code/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) return setMsg(data.error || 'The code could not be sent. Please try again.');
      setCode('');
      setTotp('');
      setNeedsTotp(false);
      setStep('code');
    } catch {
      setMsg('No connection. Check the internet and try again.');
    } finally {
      setBusy(false);
    }
  };

  const checkCode = async (e?: React.FormEvent, value = code) => {
    e?.preventDefault();
    if (value.replace(/\D/g, '').length !== 6) return setMsg('Type the 6-digit code from the email.');
    if (needsTotp && !totp.trim()) return setMsg('Type the code from your authenticator app too.');
    setBusy(true);
    setMsg('');
    try {
      const res = await fetch('/api/auth/code/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), code: value, totp: needsTotp ? totp.trim() : undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; requiresTwoFactor?: boolean };
      if (res.status === 401 && data.requiresTwoFactor) {
        setNeedsTotp(true);
        return setMsg('This account also asks for the code from your authenticator app.');
      }
      if (!res.ok || !data.ok) return setMsg(data.error || 'Sign-in failed. Please try again.');
      signedIn();
    } catch {
      setMsg('No connection. Check the internet and try again.');
    } finally {
      setBusy(false);
    }
  };

  const setup = async () => {
    setBusy(true);
    setMsg('');
    try {
      await setUpFingerprint();
      go();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const links = 'flex flex-wrap justify-center gap-x-4 gap-y-1 pt-1 text-[13px]';
  const linkBtn = 'inline-flex items-center gap-1.5 font-medium text-primary hover:underline';

  if (!app) return <AuthForm mode="login" next={next} googleEnabled={googleEnabled} />;

  return (
    <div className="space-y-4">
      {msg ? <Alert tone="error">{msg}</Alert> : null}

      {step === 'unlock' && saved ? (
        <div className="space-y-2 text-center">
          <p className="break-all text-[13.5px] text-muted-foreground">{saved.email}</p>
          <FingerprintCircle onClick={() => void unlock()} busy={busy} label="Sign in with fingerprint" />
          <p className="text-[13px] text-muted-foreground">Touch the button and use your fingerprint or face.</p>
          <div className={links}>
            <button type="button" className={linkBtn} onClick={() => { setStep('email'); setMsg(''); }}>
              <Mail className="size-3.5" /> Use an email code instead
            </button>
            <button type="button" className={linkBtn} onClick={() => { setStep('password'); setMsg(''); }}>
              <KeyRound className="size-3.5" /> Password or Google
            </button>
          </div>
        </div>
      ) : null}

      {step === 'email' ? (
        <form onSubmit={sendCode} className="space-y-3.5" noValidate>
          {googleEnabled ? (
            <Button variant="outline" className="w-full" asChild>
              <a href={`/api/auth/google?next=${encodeURIComponent(next)}`}>
                <GoogleIcon /> Continue with Google
              </a>
            </Button>
          ) : null}
          <Field label="Email" htmlFor="code-email" hint="We email you a 6-digit code. No password needed.">
            <Input
              id="code-email"
              type="email"
              inputMode="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </Field>
          <Button type="submit" variant="brand" className="w-full" loading={busy}>
            <Mail className="size-4" /> Email me a code
          </Button>
          <div className={links}>
            {saved ? (
              <button type="button" className={linkBtn} onClick={() => { setStep('unlock'); setMsg(''); }}>
                <Fingerprint className="size-3.5" /> Use fingerprint
              </button>
            ) : null}
            <button type="button" className={linkBtn} onClick={() => { setStep('password'); setMsg(''); }}>
              <KeyRound className="size-3.5" /> Sign in with password
            </button>
          </div>
        </form>
      ) : null}

      {step === 'code' ? (
        <form onSubmit={checkCode} className="space-y-3.5" noValidate>
          <p className="text-[13.5px] text-muted-foreground">
            If <b className="break-all text-foreground">{email.trim()}</b> has an account, a code is in its inbox now. It
            works for 10 minutes.
          </p>
          <Input
            className="h-16 text-center font-mono text-[28px] font-bold tracking-[0.45em]"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            aria-label="6-digit code"
            placeholder="••••••"
            value={code}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(v);
              if (v.length === 6 && !needsTotp) void checkCode(undefined, v);
            }}
          />
          {needsTotp ? (
            <Field label="Authenticator app code" htmlFor="code-totp">
              <Input id="code-totp" inputMode="numeric" autoComplete="one-time-code" value={totp} onChange={(e) => setTotp(e.target.value)} />
            </Field>
          ) : null}
          <Button type="submit" variant="brand" className="w-full" loading={busy}>
            <ShieldCheck className="size-4" /> Sign in
          </Button>
          <div className={links}>
            <button type="button" className={linkBtn} onClick={() => { setStep('email'); setMsg(''); }}>
              <ArrowLeft className="size-3.5" /> Change email
            </button>
            <button type="button" className={linkBtn} disabled={busy} onClick={() => void sendCode()}>
              Send a new code
            </button>
          </div>
        </form>
      ) : null}

      {step === 'password' ? (
        <>
          <AuthForm
            mode="login"
            next={next}
            googleEnabled={googleEnabled}
            onSuccess={signedIn}
          />
          <div className={links}>
            <button type="button" className={linkBtn} onClick={() => { setStep('email'); setMsg(''); }}>
              <Mail className="size-3.5" /> Email me a code instead
            </button>
          </div>
        </>
      ) : null}

      {step === 'setup' ? (
        <div className="space-y-2 text-center">
          <h2 className="font-display text-[20px] font-bold">Use your fingerprint?</h2>
          <p className="text-[13.5px] text-muted-foreground">
            Next time the app opens with your fingerprint or face, without a code. A new phone asks for an email code
            again.
          </p>
          <FingerprintCircle onClick={() => void setup()} busy={busy} label="Turn on fingerprint sign-in" />
          <Button variant="brand" className="w-full" loading={busy} onClick={() => void setup()}>
            <Fingerprint className="size-4" /> Turn on fingerprint
          </Button>
          <div className={links}>
            <button type="button" className={linkBtn} onClick={go}>
              Not now
            </button>
          </div>
        </div>
      ) : null}

      {saved && step !== 'setup' ? (
        <p className="text-center">
          <button
            type="button"
            className="text-[12px] text-muted-foreground underline underline-offset-2"
            onClick={() => {
              if (confirm('Turn off fingerprint sign-in on this device?')) {
                forgetPasskey();
                setSaved(null);
                setStep('email');
              }
            }}
          >
            Not your phone? Turn off fingerprint here
          </button>
        </p>
      ) : null}
    </div>
  );
}
