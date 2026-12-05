import { renderQr } from '@/lib/qr/render';
import type { QrDesign } from '@/lib/qr/types';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/**
 * Pieces of the platform admin's QR views (owner, 5 Dec 2026: every QR's image, source, destination and details —
 * account codes and visitor codes alike). Server-rendered.
 */

/** The QR as it prints, drawn by the product's own renderer. */
export function QrThumb({ data, design, size = 56, id }: { data: string; design?: unknown; size?: number; id: string }) {
  let svg = '';
  try {
    svg = renderQr(data || ' ', (design ?? {}) as Partial<QrDesign>, { size, idPrefix: `a${id.slice(-8)}`, branding: null }).svg;
  } catch {
    return <span className="grid shrink-0 place-items-center rounded-lg border border-dashed border-border text-[10px] text-muted-foreground" style={{ width: size, height: size }}>—</span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`}
      width={size}
      height={size}
      alt="QR code"
      className="shrink-0 rounded-lg border border-border bg-white p-0.5"
    />
  );
}

/** What the code opens or contains; links are clickable. */
export function Destination({ text, className }: { text: string | null | undefined; className?: string }) {
  if (!text) return <span className="text-muted-foreground">—</span>;
  const isLink = /^https?:\/\//i.test(text);
  return isLink ? (
    <a href={text} target="_blank" rel="noopener noreferrer nofollow" className={cn('break-all text-primary hover:underline', className)}>
      {text}
    </a>
  ) : (
    <span className={cn('whitespace-pre-wrap break-all', className)}>{text}</span>
  );
}

const VIA: Record<string, string> = { dashboard: 'Dashboard', api: 'API', bulk: 'Bulk import', homepage: 'Homepage generator' };
export function ViaBadge({ via }: { via: string | null | undefined }) {
  return <Badge variant="outline">{via ? (VIA[via] ?? via) : 'Unknown'}</Badge>;
}

export function formatWhen(date: Date | null | undefined, timeZone = 'UTC'): string {
  if (!date) return '—';
  try {
    return date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone });
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

/** A label / value list. */
export function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 text-[13px] sm:grid-cols-[10rem_minmax(0,1fr)]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
