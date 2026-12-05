'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, Download, LayoutDashboard, Menu, Plus, QrCode, Share, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isStandalone } from '@/lib/device-lock';
import { cn } from '@/lib/utils';

// QR ALTRIX as a phone app (owner, 5 Dec 2026; as in the Resin Art admin app): service worker, an "Install app"
// button, and a bottom tab bar on phones.

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: BIP | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BIP;
    listeners.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((f) => f());
  });
}

/** Registers the service worker (production only; dev reloads must stay fresh). */
export function useServiceWorker() {
  React.useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }, []);
}

/** Sign-out: no page of this person stays kept on the device. */
export async function clearKeptPages() {
  try {
    await caches.delete('qra-pages-v1');
  } catch {
    /* no cache storage */
  }
}

/** "Install app": Android/desktop use the browser prompt, iPhone gets the Share › Add to Home Screen hint. */
export function InstallApp() {
  const [, force] = React.useReducer((x: number) => x + 1, 0);
  const [ios, setIos] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    setMounted(true);
    listeners.add(force);
    return () => {
      listeners.delete(force);
    };
  }, []);
  if (!mounted || isStandalone()) return null;
  const iPhone = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!deferred && !iPhone) return null;
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          if (deferred) {
            await deferred.prompt();
            deferred = null;
            force();
          } else setIos(true);
        }}
      >
        <Download /> <span className="hidden sm:inline">Install app</span>
      </Button>
      {ios ? (
        <div role="dialog" aria-label="Install on iPhone" className="fixed inset-x-4 bottom-24 z-50 rounded-2xl border border-border bg-card p-4 shadow-lifted">
          <button className="absolute right-3 top-3 text-muted-foreground" onClick={() => setIos(false)} aria-label="Close">
            <X className="size-4" />
          </button>
          <b className="block text-[14px]">Install QR ALTRIX</b>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Tap <Share className="inline size-4 align-[-3px]" /> <b>Share</b> in Safari, then <b>Add to Home Screen</b>.
          </p>
        </div>
      ) : null}
    </>
  );
}

const TABS = [
  { href: '/dashboard', label: 'Home', icon: LayoutDashboard, exact: true },
  { href: '/dashboard/codes', label: 'Codes', icon: QrCode },
  { href: '/dashboard/new', label: 'New', icon: Plus },
  { href: '/dashboard/stats', label: 'Stats', icon: BarChart3 },
];

/** Bottom tabs on phones, like an app. */
export function TabBar({ onMenu }: { onMenu: () => void }) {
  const pathname = usePathname() ?? '';
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      {TABS.map((t) => {
        const on = t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', on ? 'text-primary' : 'text-muted-foreground')}
          >
            <t.icon className="size-5" />
            {t.label}
          </Link>
        );
      })}
      <button type="button" onClick={onMenu} className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground">
        <Menu className="size-5" />
        More
      </button>
    </nav>
  );
}
