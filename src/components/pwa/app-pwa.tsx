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

/** Bottom tabs on phones: a floating pill, as in the Resin Art admin app. */
export function TabBar({ onMenu }: { onMenu: () => void }) {
  const pathname = usePathname() ?? '';
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-3.5 bottom-[calc(14px+env(safe-area-inset-bottom))] z-40 mx-auto grid max-w-[520px] grid-cols-5 gap-0.5 rounded-full border border-border bg-background/90 p-1.5 shadow-[0_18px_38px_-16px_rgb(15_23_42/0.38),0_3px_10px_-2px_rgb(15_23_42/0.08)] backdrop-blur-xl backdrop-saturate-150 lg:hidden"
    >
      {TABS.map((t) => {
        const on = t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn(
              'flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-semibold transition-[background,color,transform] active:scale-95',
              on ? 'bg-primary-soft text-primary [&_svg]:stroke-[2.3]' : 'text-muted-foreground',
            )}
          >
            <t.icon className="size-5" />
            {t.label}
          </Link>
        );
      })}
      <button
        type="button"
        onClick={onMenu}
        className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-semibold text-muted-foreground transition-transform active:scale-95"
      >
        <Menu className="size-5" />
        More
      </button>
    </nav>
  );
}
