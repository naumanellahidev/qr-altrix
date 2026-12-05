import type { Metadata } from 'next';
import { prisma } from '@/lib/db';
import { env } from '@/lib/env';
import { requirePlatformAdmin } from '@/lib/auth';
import { queueStats } from '@/lib/queue';
import { redisPing } from '@/lib/redis';
import { storageUsage } from '@/lib/storage';
import { backupStatus } from '@/lib/backups';
import { PageHeader } from '@/components/ui/page-header';
import { SystemView, type HealthPayload } from '@/components/dashboard/admin/system-view';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = { title: 'System & queue' };
export const dynamic = 'force-dynamic';

export default async function AdminSystemPage() {
  await requirePlatformAdmin();

  const started = Date.now();
  let databaseOk = true;
  let databaseLatency: number | null = null;
  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseLatency = Date.now() - started;
  } catch {
    databaseOk = false;
  }

  const [redis, queue, storage, backups] = await Promise.all([
    redisPing(),
    queueStats().catch(() => null),
    storageUsage().catch(() => ({ bytes: 0, files: 0 })),
    backupStatus(),
  ]);

  const initial: HealthPayload = {
    database: { ok: databaseOk, latencyMs: databaseLatency },
    redis,
    queue,
    storage,
    backups,
    config: {
      appUrl: env.appUrl,
      shortUrlBase: env.shortUrlBase,
      storageDriver: env.storage.driver,
      smtpConfigured: Boolean(env.smtp.host),
      googleOauth: env.google.enabled,
      workerConcurrency: env.workerConcurrency,
    },
  };

  return (
    <>
      <PageHeader
        title="System & queue"
        description="Health of the pieces this install depends on, and the background job queue."
      />
      <SafetyStatus />
      <SystemView initial={initial} />
    </>
  );
}

/** Domain reputation and threat-feed status from the daily safety watch (lib/safety/watch). */
async function SafetyStatus() {
  const [row, entries] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: 'safety.domainStatus' } }),
    prisma.threatEntry.count(),
  ]);
  const v = (row?.value ?? null) as null | {
    checkedAt: string;
    rescan?: { checked: number; disabled: number; reported: number };
    own?: string[];
    dns?: { host: string; list: string; state: string; answer?: string }[];
  };
  const listed = v?.dns?.filter((d) => d.state === 'listed') ?? [];
  const bad = listed.length > 0 || (v?.own?.length ?? 0) > 0;
  return (
    <Card className={`mb-5 p-4 text-[13px] ${bad ? 'border-destructive/40' : ''}`}>
      <p className="mb-1 font-semibold">{bad ? 'Domain reputation: problem found' : 'Domain reputation'}</p>
      {v ? (
        <ul className="space-y-0.5 text-muted-foreground">
          <li>Last daily check: {new Date(v.checkedAt).toUTCString()}</li>
          <li>Threat list entries: {entries.toLocaleString()}</li>
          {v.rescan ? <li>Live codes re-checked: {v.rescan.checked} · switched off {v.rescan.disabled} · for review {v.rescan.reported}</li> : null}
          {(v.dns ?? []).map((d) => (
            <li key={`${d.host}-${d.list}`} className={d.state === 'listed' ? 'font-semibold text-destructive' : ''}>
              {d.host} on {d.list}: {d.state}
              {d.answer ? ` (${d.answer})` : ''}
            </li>
          ))}
          {(v.own ?? []).map((note) => (
            <li key={note} className="font-semibold text-destructive">{note}</li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Not checked yet — the first check runs within an hour of the worker starting.</p>
      )}
    </Card>
  );
}
