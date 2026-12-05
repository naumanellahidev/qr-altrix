'use client';

// Fingerprint / face sign-in on this device (WebAuthn passkey), as in the Resin Art admin app (owner, 5 Dec 2026).
// The passkey id is remembered on the device; a new phone has none and signs in with an email code first.
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';

const KEY = 'qra.passkey';
const UNLOCKED = 'qra.unlocked';
const AUTO = 'qra.fp-auto';
export interface SavedPasskey {
  credentialId: string;
  email: string;
  host: string;
}

const safe = <T,>(f: () => T, fallback: T): T => {
  try {
    return f();
  } catch {
    return fallback;
  }
};

export function savedPasskey(): SavedPasskey | null {
  return safe(() => {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null') as SavedPasskey | null;
    return s && s.host === window.location.host ? s : null;
  }, null);
}
export const forgetPasskey = () => safe(() => localStorage.removeItem(KEY), undefined);
export const markUnlocked = () => safe(() => sessionStorage.setItem(UNLOCKED, '1'), undefined);
export const isUnlocked = () => safe(() => sessionStorage.getItem(UNLOCKED) === '1', false);

/** The prompt opens by itself once each time the app is opened; after a cancel the button stays. */
export function autoPromptOnce(): boolean {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return false;
  return safe(() => {
    if (sessionStorage.getItem(AUTO)) return false;
    sessionStorage.setItem(AUTO, '1');
    return true;
  }, false);
}

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** Does this device have a fingerprint / face / screen lock that can be used? */
export async function canUseFingerprint(): Promise<boolean> {
  if (!browserSupportsWebAuthn()) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

function deviceName(): string {
  const ua = navigator.userAgent;
  const m = ua.match(/Android [\d.]+; ([^;)]+)/);
  if (m) return m[1].trim();
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Windows/.test(ua)) return 'Windows computer';
  if (/Mac OS/.test(ua)) return 'Mac';
  return 'This device';
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string; code?: string };
  if (!res.ok || data.ok === false) {
    if (data.code === 'passkey_unknown') forgetPasskey();
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
  return data;
}

/** Sign in with the fingerprint saved on this device. */
export async function signInWithFingerprint(): Promise<{ userId: string; qrCodeId?: string | null }> {
  const saved = savedPasskey();
  const { options, challengeId } = await post<{ options: unknown; challengeId: string }>('/api/auth/passkey/login/options', {
    credentialId: saved?.credentialId,
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const response = await startAuthentication({ optionsJSON: options as any });
  const result = await post<{ userId: string; qrCodeId?: string | null }>('/api/auth/passkey/login/verify', { challengeId, response });
  markUnlocked();
  return result;
}

/** Signed in: keep a fingerprint for this device. */
export async function setUpFingerprint(): Promise<void> {
  const { options, challengeId } = await post<{ options: unknown; challengeId: string }>('/api/auth/passkey/register/options', {});
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const response = await startRegistration({ optionsJSON: options as any });
  const r = await post<{ credentialId: string; email: string }>('/api/auth/passkey/register/verify', { challengeId, response, deviceName: deviceName() });
  safe(() => localStorage.setItem(KEY, JSON.stringify({ credentialId: r.credentialId, email: r.email, host: window.location.host })), undefined);
  markUnlocked();
}

/** A person cancelling the fingerprint prompt is not an error worth showing. */
export const cancelled = (e: unknown) =>
  e instanceof Error && /NotAllowedError|AbortError|cancel|timed out|not allowed/i.test(`${e.name} ${e.message}`);
