import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { requirePlatformAdmin } from '@/lib/auth';
import { encodedPayloadFor } from '@/lib/qr/service';
import { shortLinkFor } from '@/lib/routing/resolve';
import { getTypeDef } from '@/lib/qr/catalog';
import { maskContent } from '@/lib/qr/mask';
import { SECURITY_EVENT_LABELS } from '@/lib/audit';
import { compactNumber } from '@/lib/utils';
import { PageHeader } from '@/components/ui/page-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CodeActions } from '@/components/dashboard/admin/row-actions';
import { Destination, Facts, QrThumb, ViaBadge, formatWhen } from '@/components/dashboard/admin/qr-data';

export const metadata: Metadata = { title: 'QR code details' };
export const dynamic = 'force-dynamic';

const show = (v: unknown): React.ReactNode =>
  v === null || v === undefined || v === '' ? null : typeof v === 'object' ? JSON.stringify(v) : String(v);

/** Everything about one account's QR code, for the platform admin (owner, 5 Dec 2026). */
export default async function AdminCodeDetail({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requirePlatformAdmin();
  const tz = admin.user.timezone || 'UTC';
  const { id } = await params;
  const qr = await prisma.qRCode.findUnique({
    where: { id },
    include: {
      design: true,
      destinations: { orderBy: { priority: 'asc' } },
      creator: { select: { email: true, name: true } },
      folder: { select: { name: true } },
      customDomain: { select: { host: true, status: true } },
      workspace: { select: { name: true, owner: { select: { email: true } } } },
    },
  });
  if (!qr) notFound();

  const group = async (by: 'country' | 'deviceType' | 'browser' | 'os' | 'referrer') =>
    (
      await prisma.scanEvent.groupBy({
        by: [by],
        where: { qrCodeId: id },
        _count: { _all: true },
        orderBy: { _count: { [by]: 'desc' } },
        take: 6,
      })
    ).map((r) => [String((r as Record<string, unknown>)[by] ?? 'Unknown'), r._count._all] as const);
  const [countries, devices, browsers, systems, referrers, events] = await Promise.all([
    group('country'),
    group('deviceType'),
    group('browser'),
    group('os'),
    group('referrer'),
    prisma.securityEvent.findMany({
      where: { meta: { path: ['qrCodeId'], equals: id } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { user: { select: { email: true } } },
    }),
  ]);

  const content = maskContent(qr.content);
  const payload = encodedPayloadFor({ ...qr, content });
  const def = getTypeDef(qr.type);
  const d = (qr.design ?? {}) as Record<string, unknown>;
  const list = (rows: readonly (readonly [string, number])[]) =>
    rows.length ? rows.map(([k, n]) => `${k} (${compactNumber(n)})`).join(', ') : null;

  return (
    <>
      <PageHeader
        title={qr.name}
        description={`${def?.label ?? qr.type} · ${qr.kind === 'DYNAMIC' ? 'Dynamic' : 'Static'}`}
        actions={<CodeActions qrCodeId={qr.id} name={qr.name} status={qr.status} />}
      >
        <Link href="/admin/codes" className="text-[13px] text-primary hover:underline">← All QR codes</Link>
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card className="flex flex-col items-center gap-3 p-5">
          <QrThumb data={payload} design={qr.design} id={qr.id} size={220} />
          <Badge variant={qr.status === 'ACTIVE' ? 'success' : qr.status === 'ADMIN_DISABLED' ? 'destructive' : 'outline'}>{qr.status}</Badge>
          {qr.kind === 'DYNAMIC' ? <Destination text={shortLinkFor(qr)} className="text-center text-[12.5px]" /> : null}
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="mb-3 text-[14px] font-semibold">Where it goes</h2>
            <Facts
              rows={[
                ['Destination', <Destination key="d" text={typeof content.url === 'string' ? content.url : payload} />],
                ...qr.destinations
                  .filter((x) => x.kind !== 'DEFAULT')
                  .map((x): [string, React.ReactNode] => [`Rule: ${x.kind}${x.matchValue ? ` = ${x.matchValue}` : ''}`, <Destination key={x.id} text={x.url} />]),
                ['Encoded text', <span key="p" className="break-all font-mono text-[12px]">{payload}</span>],
              ]}
            />
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-[14px] font-semibold">Who made it, and how</h2>
            <Facts
              rows={[
                ['Made by', qr.creator ? `${qr.creator.name ? `${qr.creator.name} · ` : ''}${qr.creator.email}` : null],
                ['Workspace', `${qr.workspace.name} (owner ${qr.workspace.owner?.email ?? '—'})`],
                ['Made with', <ViaBadge key="v" via={qr.createdVia} />],
                ['Folder', qr.folder?.name ?? null],
                ['Custom domain', qr.customDomain ? `${qr.customDomain.host} (${qr.customDomain.status})` : null],
                ['Created', formatWhen(qr.createdAt, tz)],
                ['Last changed', formatWhen(qr.updatedAt, tz)],
              ]}
            />
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-[14px] font-semibold">Content</h2>
            <Facts rows={Object.entries(content).map(([k, v]): [string, React.ReactNode] => [k, show(v)])} />
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-[14px] font-semibold">Options and design</h2>
            <Facts
              rows={[
                ['Password', qr.passwordHash ? 'Yes' : 'No'],
                ['Schedule', qr.scheduleEnabled ? `${formatWhen(qr.scheduleStart, tz)} → ${formatWhen(qr.scheduleEnd, tz)}` : 'No'],
                ['Scan limit', qr.scanLimitEnabled ? String(qr.scanLimitMax ?? '') : 'No'],
                ['Time rules', show(qr.timeRules)],
                ['UTM', show(qr.utm)],
                ['Colours', [d.fgColor, d.bgColor].filter(Boolean).join(' on ') || null],
                ['Shapes', [d.bodyShape, d.eyeFrameShape, d.eyeBallShape].filter(Boolean).join(' · ') || null],
                ['Logo', show(d.logoPreset ?? (d.logoUrl ? 'Uploaded' : null))],
                ['Frame', show(d.frame)],
              ]}
            />
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-[14px] font-semibold">Scans</h2>
            <Facts
              rows={[
                ['Total', `${compactNumber(qr.scanCount)} (${compactNumber(qr.uniqueScanCount)} unique)`],
                ['First / last', `${formatWhen(qr.firstScanAt, tz)} / ${formatWhen(qr.lastScanAt, tz)}`],
                ['Countries', list(countries)],
                ['Devices', list(devices)],
                ['Browsers', list(browsers)],
                ['Systems', list(systems)],
                ['Came from', list(referrers)],
              ]}
            />
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-[14px] font-semibold">History</h2>
            {events.length ? (
              <ul className="space-y-1.5 text-[13px]">
                {events.map((e) => (
                  <li key={e.id} className="flex flex-wrap gap-x-2">
                    <span className="text-muted-foreground">{formatWhen(e.createdAt, tz)}</span>
                    <span>{SECURITY_EVENT_LABELS[e.type] ?? e.type}</span>
                    {e.user?.email ? <span className="text-muted-foreground">· {e.user.email}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-muted-foreground">No recorded changes.</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
