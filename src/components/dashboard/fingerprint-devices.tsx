'use client';

import * as React from 'react';
import { Fingerprint, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { SectionHeader } from '@/components/ui/page-header';
import { canUseFingerprint, cancelled, forgetPasskey, savedPasskey, setUpFingerprint } from '@/lib/device-lock';
import { useDateFormat, DATE } from '@/lib/hooks/use-date-format';

interface Device {
  id: string;
  credentialId: string;
  deviceName: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** Settings → Security: turn fingerprint sign-in on for this device, see and remove the others (a lost phone). */
export function FingerprintDevices() {
  const formatDate = useDateFormat();
  const [devices, setDevices] = React.useState<Device[] | null>(null);
  const [here, setHere] = React.useState<string | null>(null);
  const [supported, setSupported] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await fetch('/api/auth/passkey', { cache: 'no-store' }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { passkeys?: Device[] } | null;
    const list = data?.passkeys ?? [];
    setDevices(list);
    const saved = savedPasskey();
    // Removed elsewhere: this device forgets it too.
    if (saved && !list.some((d) => d.credentialId === saved.credentialId)) forgetPasskey();
    setHere(savedPasskey()?.credentialId ?? null);
  }, []);

  React.useEffect(() => {
    void load();
    void canUseFingerprint().then(setSupported);
  }, [load]);

  const turnOn = async () => {
    setBusy(true);
    try {
      await setUpFingerprint();
      toast.success('Fingerprint sign-in is on for this device');
      await load();
    } catch (e) {
      if (!cancelled(e)) toast.error(e instanceof Error ? e.message : 'Could not turn it on');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (d: Device) => {
    if (!confirm(`Remove fingerprint sign-in from "${d.deviceName}"?`)) return;
    const res = await fetch(`/api/auth/passkey?id=${encodeURIComponent(d.id)}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) return toast.error('Could not remove it. Please try again.');
    if (d.credentialId === here) forgetPasskey();
    toast.success('Removed');
    await load();
  };

  return (
    <Card className="p-5">
      <SectionHeader
        title="Fingerprint sign-in"
        description="Open the app with your fingerprint or face instead of a password or code."
        actions={here ? <Badge variant="success">On here</Badge> : <Badge variant="outline">Off here</Badge>}
      />
      <div className="mt-4 space-y-3">
        {!here && supported ? (
          <Button variant="brand" loading={busy} onClick={() => void turnOn()}>
            <Fingerprint /> Turn on for this device
          </Button>
        ) : null}
        {!supported && !here ? (
          <p className="text-[13px] text-muted-foreground">This device or browser has no fingerprint, face or screen lock to use.</p>
        ) : null}
        {devices && devices.length > 0 ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {devices.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-medium">
                    {d.deviceName}
                    {d.credentialId === here ? <span className="ml-1.5 text-[12px] text-success">(this device)</span> : null}
                  </span>
                  <span className="block text-[12px] text-muted-foreground">
                    Added {formatDate(d.createdAt, DATE)}
                    {d.lastUsedAt ? ` · last used ${formatDate(d.lastUsedAt, DATE)}` : ''}
                  </span>
                </span>
                <Button variant="ghost" size="icon-sm" aria-label={`Remove ${d.deviceName}`} onClick={() => void remove(d)}>
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Card>
  );
}
