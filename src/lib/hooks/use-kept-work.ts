'use client';

import * as React from 'react';

/**
 * Work in progress kept on this device (owner, 5 Dec 2026): on a phone, leaving the app to copy some text can make
 * the system close the page, and coming back used to start the QR code from nothing. The form's state is written
 * here as it changes (and at once when the app goes to the background), and put back when the page opens again.
 * Kept for a day; cleared when the work is saved and on sign-out. Never holds passwords.
 */
const PREFIX = 'qra.keep:';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface Kept<T> {
  t: number;
  v: T;
}

export function readKept<T>(key: string, now = Date.now()): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const kept = JSON.parse(raw) as Kept<T>;
    if (!kept || typeof kept.t !== 'number' || now - kept.t > MAX_AGE_MS) {
      localStorage.removeItem(PREFIX + key);
      return null;
    }
    return kept.v;
  } catch {
    return null;
  }
}

export function writeKept<T>(key: string, value: T, now = Date.now()): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ t: now, v: value } satisfies Kept<T>));
  } catch {
    /* storage full or blocked: the page still works, only without the kept copy */
  }
}

export function clearKept(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* storage blocked */
  }
}

/** Sign-out: nothing one person was making stays for the next one on this device. */
export function clearAllKept(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch {
    /* storage blocked */
  }
}

/**
 * Keep `snapshot` under `key` while `key` is set (null = keep nothing). Only changed work is kept: what the page
 * opened with (or what `clear` was last called on) is not. On the first render after the page opens, a kept copy
 * is handed to `restore`. `restored` turns true once something was brought back; `clear` after a save.
 */
export function useKeptWork<T>(
  key: string | null,
  snapshot: T,
  restore: (value: T) => void,
): { restored: boolean; clear: () => void } {
  const [restored, setRestored] = React.useState(false);
  const ready = React.useRef(false);
  const json = JSON.stringify(snapshot);
  const latest = React.useRef(json);
  latest.current = json;
  const baseline = React.useRef(json);
  const keyRef = React.useRef(key);
  keyRef.current = key;

  const write = React.useCallback(() => {
    const k = keyRef.current;
    if (!k || !ready.current) return;
    if (latest.current === baseline.current) clearKept(k); // changed back: nothing to bring back
    else writeKept(k, JSON.parse(latest.current) as T);
  }, []);

  // Bring the kept work back once, before anything is written over it.
  React.useEffect(() => {
    if (key) {
      const kept = readKept<T>(key);
      if (kept !== null) {
        restore(kept);
        setRestored(true);
      }
    }
    ready.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Write shortly after each change.
  React.useEffect(() => {
    if (!key) return;
    const timer = window.setTimeout(write, 300);
    return () => window.clearTimeout(timer);
  }, [key, json, write]);

  // The app goes to the background (another app opened): write now, the system may close the page next.
  React.useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') write();
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', write);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', write);
    };
  }, [write]);

  const clear = React.useCallback(() => {
    if (keyRef.current) clearKept(keyRef.current);
    baseline.current = latest.current;
  }, []);

  return { restored, clear };
}
