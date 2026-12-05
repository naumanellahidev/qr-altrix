import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { resolveActor, actorCan } from '@/lib/api/actor';
import { encodedPayloadFor } from '@/lib/qr/service';
import { shortLinkFor } from '@/lib/routing/resolve';
import { maskContent } from '@/lib/qr/mask';
import { rowsToCsv } from '@/lib/analytics';
import { fail, withApi } from '@/lib/api/respond';

/**
 * GET /api/v1/qr/export?format=csv|json — every code of the workspace (deleted ones too): the exact link printed in
 * the QR, where it goes, when it was made, and its scans per day (JSON). The user's insurance against losing us
 * (owner, 5 Dec 2026).
 */
export const GET = withApi(async (request: Request) => {
  const result = await resolveActor(request);
  if (!result.ok) return fail(result.error, result.status, { headers: result.headers });
  const { actor } = result;
  if (!actorCan(actor, 'qr.read')) return fail('This key cannot read QR codes', 403);
  const format = new URL(request.url).searchParams.get('format') === 'json' ? 'json' : 'csv';

  const codes = await prisma.qRCode.findMany({
    where: { workspaceId: actor.workspaceId },
    orderBy: { createdAt: 'asc' },
    include: { customDomain: { select: { host: true, status: true } }, destinations: true, folder: { select: { name: true } } },
  });

  const rows = codes.map((qr) => {
    const content = maskContent(qr.content);
    return {
      id: qr.id,
      name: qr.name,
      type: qr.type,
      kind: qr.kind,
      status: qr.status,
      link_in_qr: qr.kind === 'DYNAMIC' ? shortLinkFor(qr) : '',
      encoded_text: encodedPayloadFor({ ...qr, content }),
      destination: typeof content.url === 'string' ? content.url : '',
      folder: qr.folder?.name ?? '',
      scans: String(qr.scanCount),
      unique_scans: String(qr.uniqueScanCount),
      first_scan: qr.firstScanAt?.toISOString() ?? '',
      last_scan: qr.lastScanAt?.toISOString() ?? '',
      created: qr.createdAt.toISOString(),
      deleted: qr.deletedAt?.toISOString() ?? '',
    };
  });
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === 'csv') {
    return new NextResponse(rowsToCsv(rows), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="qr-altrix-codes-${stamp}.csv"`,
        'cache-control': 'no-store',
      },
    });
  }

  // Scans per code per day, in one query.
  const ids = codes.map((c) => c.id);
  const daily = ids.length
    ? await prisma.$queryRaw<{ qrCodeId: string; day: Date; scans: bigint }[]>`
        SELECT "qrCodeId", date_trunc('day', "createdAt") AS day, count(*)::bigint AS scans
        FROM "ScanEvent" WHERE "qrCodeId" IN (${Prisma.join(ids)})
        GROUP BY 1, 2 ORDER BY 1, 2`
    : [];
  const byCode = new Map<string, { day: string; scans: number }[]>();
  for (const d of daily) {
    const list = byCode.get(d.qrCodeId) ?? [];
    list.push({ day: d.day.toISOString().slice(0, 10), scans: Number(d.scans) });
    byCode.set(d.qrCodeId, list);
  }
  const body = {
    exportedAt: new Date().toISOString(),
    codes: rows.map((r, i) => ({
      ...r,
      content: maskContent(codes[i].content),
      rules: codes[i].destinations.filter((d) => d.kind !== 'DEFAULT').map((d) => ({ kind: d.kind, match: d.matchValue, url: d.url })),
      scansByDay: byCode.get(r.id) ?? [],
    })),
  };
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="qr-altrix-codes-${stamp}.json"`,
      'cache-control': 'no-store',
    },
  });
});

export const dynamic = 'force-dynamic';
