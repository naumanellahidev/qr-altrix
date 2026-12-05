import 'server-only';
import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';
import { parseClient } from '@/lib/request';
import { visitorFingerprint } from '@/lib/hash';
import { maskPayload } from '@/lib/qr/mask';

/**
 * Codes made on the public generator and downloaded (owner, 5 Dec 2026: the admin sees every QR made, by
 * visitors too). One row per visitor and content; another download of the same code counts up and adds its format.
 * The visitor is an HMAC of address + browser (not reversible); Wi-Fi passwords are masked before storing.
 */
export const GENERATED_KEEP_DAYS = 180;

const clip = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** Only the path of our own page; a full URL from elsewhere is reduced to its host. */
export function cleanSource(raw: unknown): string | null {
  const v = clip(raw, 300);
  if (!v) return null;
  if (v.startsWith('/')) return v.split(/[?#]/)[0].slice(0, 200);
  return null;
}
export function cleanReferrer(raw: unknown, ownHost: string | null): string | null {
  const v = clip(raw, 500);
  if (!v) return null;
  try {
    const u = new URL(v);
    if (ownHost && u.hostname === ownHost) return null;
    return u.hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

export async function recordGeneratedCode(input: {
  headers: Headers;
  data: string;
  format: string;
  qrType?: string | null;
  name?: string | null;
  design?: unknown;
  source?: unknown;
  ref?: unknown;
  userId?: string | null;
}): Promise<void> {
  try {
    const client = parseClient(input.headers);
    if (client.isBot) return;
    const data = maskPayload(input.data).slice(0, 4000);
    const dataHash = createHash('sha256').update(data).digest('hex');
    const visitorId = visitorFingerprint([client.ip, client.userAgent, 'generated-qr']);
    const ownHost = (input.headers.get('x-forwarded-host') ?? input.headers.get('host') ?? '').split(':')[0] || null;
    const existing = await prisma.generatedQRCode.findUnique({ where: { visitorId_dataHash: { visitorId, dataHash } } });
    if (existing) {
      const formats = new Set(existing.formats.split(',').filter(Boolean));
      formats.add(input.format);
      await prisma.generatedQRCode.update({
        where: { id: existing.id },
        data: {
          downloads: { increment: 1 },
          formats: [...formats].join(','),
          lastAt: new Date(),
          name: clip(input.name, 120) ?? existing.name,
          design: (input.design ?? existing.design ?? undefined) as Prisma.InputJsonValue | undefined,
          userId: input.userId ?? existing.userId,
        },
      });
      return;
    }
    await prisma.generatedQRCode.create({
      data: {
        visitorId,
        dataHash,
        data,
        qrType: clip(input.qrType, 40),
        name: clip(input.name, 120),
        design: (input.design ?? undefined) as Prisma.InputJsonValue | undefined,
        formats: input.format,
        sourcePath: cleanSource(input.source),
        referrer: cleanReferrer(input.ref, ownHost),
        country: client.country,
        region: client.region,
        city: client.city,
        deviceType: client.deviceType,
        browser: client.browser,
        os: client.os,
        language: client.language,
        userId: input.userId ?? null,
      },
    });
  } catch (error) {
    // Recording must never stop the download.
    logger.warn('generated code not recorded', { error: error instanceof Error ? error.message : String(error) });
  }
}
