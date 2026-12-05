'use client';

import { clearAllKept } from '@/lib/hooks/use-kept-work';
import { clearKeptPages } from '@/components/pwa/app-pwa';

/** Sign out on this device: the session, unsaved work and the pages kept for the app all go. */
export async function signOutHere(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
  clearAllKept();
  await clearKeptPages();
  try {
    sessionStorage.removeItem('qra.unlocked');
  } catch {
    /* storage blocked */
  }
}
