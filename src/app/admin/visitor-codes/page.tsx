import type { Metadata } from 'next';
import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { Globe } from 'lucide-react';
import { prisma } from '@/lib/db';
import { requirePlatformAdmin } from '@/lib/auth';
import { getTypeDef } from '@/lib/qr/catalog';
import { buildStaticPayload } from '@/lib/qr/payload';
import { maskContent, maskPayload } from '@/lib/qr/mask';
import { PageHeader } from '@/components/ui/page-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { AdminSearch } from '@/components/dashboard/admin/admin-search';
import { Destination, QrThumb, formatWhen } from '@/components/dashboard/admin/qr-data';

export const metadata: Metadata = { title: 'Visitor QR codes' };
export const dynamic = 'force-dynamic';

const PER_PAGE = 30;
const ci = (q: string) => ({ contains: q, mode: 'insensitive' as const });

/**
 * QR codes made on the public generator (owner, 5 Dec 2026): every code downloaded there — by visitors without an
 * account or by signed-in people — and designs saved just before signing up.
 */
export default async function VisitorCodesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; tab?: string }>;
}) {
  const admin = await requirePlatformAdmin();
  const tz = admin.user.timezone || 'UTC';
  const query = await searchParams;
  const tab = query.tab === 'drafts' ? 'drafts' : 'downloads';
  const page = Math.max(1, Number(query.page ?? '1') || 1);
  const search = query.q?.trim();
  const link = (p: number) =>
    `/admin/visitor-codes?tab=${tab}&page=${p}${search ? `&q=${encodeURIComponent(search)}` : ''}`;

  const where: Prisma.GeneratedQRCodeWhereInput = search
    ? { OR: [{ data: ci(search) }, { name: ci(search) }, { sourcePath: ci(search) }, { referrer: ci(search) }, { country: ci(search) }, { city: ci(search) }, { qrType: ci(search) }] }
    : {};

  const [rows, total, drafts, draftTotal, downloads] = await Promise.all([
    tab === 'downloads'
      ? prisma.generatedQRCode.findMany({ where, orderBy: { lastAt: 'desc' }, skip: (page - 1) * PER_PAGE, take: PER_PAGE })
      : Promise.resolve([]),
    prisma.generatedQRCode.count({ where }),
    tab === 'drafts'
      ? prisma.anonymousQRDraft.findMany({ orderBy: { createdAt: 'desc' }, skip: (page - 1) * PER_PAGE, take: PER_PAGE })
      : Promise.resolve([]),
    prisma.anonymousQRDraft.count(),
    prisma.generatedQRCode.aggregate({ _sum: { downloads: true } }),
  ]);
  const userIds = [...new Set([...rows.map((r) => r.userId), ...drafts.map((d) => d.claimedBy)].filter(Boolean) as string[])];
  const users = userIds.length
    ? new Map((await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]))
    : new Map<string, string>();
  const pages = Math.max(1, Math.ceil((tab === 'downloads' ? total : draftTotal) / PER_PAGE));

  return (
    <>
      <PageHeader
        title="Visitor QR codes"
        description={`${total} code(s) made on the public generator · ${downloads._sum.downloads ?? 0} downloads · ${draftTotal} saved before sign-up`}
        actions={
          <div className="flex flex-wrap gap-1.5">
            {[
              ['downloads', 'Downloaded'],
              ['drafts', 'Saved before sign-up'],
            ].map(([value, label]) => (
              <Button key={value} asChild size="sm" variant={tab === value ? 'subtle' : 'ghost'}>
                <Link href={`/admin/visitor-codes?tab=${value}`}>{label}</Link>
              </Button>
            ))}
          </div>
        }
      >
        {tab === 'downloads' ? <AdminSearch basePath="/admin/visitor-codes" placeholder="Search content, page, site, country or type" /> : null}
      </PageHeader>

      <Alert tone="info" className="mb-4">
        Codes made on the public generator, with or without an account (account codes are under All QR codes). Wi-Fi
        passwords are never stored. Kept 180 days after the last download.
      </Alert>

      {tab === 'downloads' ? (
        rows.length === 0 ? (
          <EmptyState icon={<Globe />} title="No visitor codes yet" description="Codes appear here when someone downloads one from the generator." />
        ) : (
          <Card flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead className="hidden lg:table-cell">Content / destination</TableHead>
                  <TableHead className="hidden md:table-cell">Made on</TableHead>
                  <TableHead className="hidden md:table-cell">Visitor</TableHead>
                  <TableHead className="text-right">Downloads</TableHead>
                  <TableHead className="hidden xl:table-cell">When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <QrThumb data={r.data} design={r.design} id={r.id} size={52} />
                        <span className="min-w-0">
                          <p className="text-[13.5px] font-medium">{r.name || getTypeDef(r.qrType ?? '')?.label || 'QR code'}</p>
                          <p className="text-[12px] text-muted-foreground">{getTypeDef(r.qrType ?? '')?.label ?? r.qrType ?? 'Static'}</p>
                          <p className="text-[12px] lg:hidden"><span className="line-clamp-2"><Destination text={r.data} /></span></p>
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden max-w-[22rem] text-[12.5px] lg:table-cell">
                      <span className="line-clamp-3"><Destination text={r.data} /></span>
                    </TableCell>
                    <TableCell className="hidden text-[12.5px] md:table-cell">
                      <p>{r.sourcePath ?? '—'}</p>
                      <p className="text-[11.5px] text-muted-foreground">{r.referrer ? `from ${r.referrer}` : 'direct'}</p>
                    </TableCell>
                    <TableCell className="hidden text-[12.5px] md:table-cell">
                      <p>{[r.city, r.region, r.country].filter(Boolean).join(', ') || '—'}</p>
                      <p className="text-[11.5px] text-muted-foreground">
                        {[r.deviceType, r.browser, r.os, r.language].filter(Boolean).join(' · ')}
                      </p>
                      {r.userId ? <Badge variant="outline" className="mt-1">{users.get(r.userId) ?? 'Signed in'}</Badge> : null}
                    </TableCell>
                    <TableCell className="text-right text-[13px] tabular-nums">
                      {r.downloads}
                      <p className="text-[11px] uppercase text-muted-foreground">{r.formats.split(',').join(' ')}</p>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-[12px] text-muted-foreground xl:table-cell">
                      <p>{formatWhen(r.createdAt, tz)}</p>
                      {r.lastAt.getTime() - r.createdAt.getTime() > 60_000 ? <p>last {formatWhen(r.lastAt, tz)}</p> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )
      ) : drafts.length === 0 ? (
        <EmptyState icon={<Globe />} title="No saved designs" description="Designs appear here when a visitor starts signing up from the generator." />
      ) : (
        <Card flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Design</TableHead>
                <TableHead className="hidden lg:table-cell">Content / destination</TableHead>
                <TableHead>Signed up</TableHead>
                <TableHead className="hidden xl:table-cell">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {drafts.map((d) => {
                const p = (d.payload ?? {}) as { type?: string; kind?: string; name?: string; content?: unknown; design?: unknown };
                const content = maskContent(p.content);
                let data = typeof content.url === 'string' ? content.url : '';
                if (!data && p.type) {
                  try {
                    data = maskPayload(buildStaticPayload(p.type, content));
                  } catch {
                    data = JSON.stringify(content);
                  }
                }
                return (
                  <TableRow key={d.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <QrThumb data={data} design={p.design} id={d.id} size={52} />
                        <span className="min-w-0">
                          <p className="text-[13.5px] font-medium">{p.name || getTypeDef(p.type ?? '')?.label || 'QR code'}</p>
                          <p className="text-[12px] text-muted-foreground">
                            {getTypeDef(p.type ?? '')?.label ?? p.type} · {p.kind === 'DYNAMIC' ? 'Dynamic' : 'Static'}
                          </p>
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden max-w-[22rem] text-[12.5px] lg:table-cell">
                      <span className="line-clamp-3"><Destination text={data} /></span>
                    </TableCell>
                    <TableCell className="text-[12.5px]">
                      {d.claimedBy ? (users.get(d.claimedBy) ?? 'Yes') : <span className="text-muted-foreground">Not yet</span>}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-[12px] text-muted-foreground xl:table-cell">{formatWhen(d.createdAt, tz)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      {pages > 1 ? (
        <div className="mt-4 flex items-center justify-between">
          <p className="text-[12.5px] text-muted-foreground">Page {page} of {pages}</p>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm" disabled={page <= 1}>
              <Link href={link(page - 1)}>Previous</Link>
            </Button>
            <Button asChild variant="outline" size="sm" disabled={page >= pages}>
              <Link href={link(page + 1)}>Next</Link>
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
