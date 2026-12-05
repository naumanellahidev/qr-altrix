import Link from 'next/link';
import { cn } from '@/lib/utils';
import { BRAND_COLORS, brandMarkSvg } from '@/lib/brand-mark';

const MARK_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(brandMarkSvg())}`;

/** The QR ALTRIX mark: the AltRix "A" with its swoosh and a QR finder square (src/lib/brand-mark.ts). */
export function BrandMark({ className, size = 32 }: { className?: string; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={MARK_SRC} width={size} height={size} alt="QR ALTRIX" className={cn('shrink-0 rounded-[24%]', className)} />;
}

export function BrandLogo({
  className,
  href = '/',
  compact = false,
  size = 30,
}: {
  className?: string;
  href?: string | null;
  compact?: boolean;
  size?: number;
}) {
  const content = (
    <span className={cn('flex items-center gap-2.5', className)}>
      <BrandMark size={size} />
      {compact ? null : (
        <span className="font-display text-[15px] font-bold leading-none tracking-[-0.02em]">
          QR{' '}
          <span
            className="bg-clip-text text-transparent"
            style={{ backgroundImage: `linear-gradient(90deg, ${BRAND_COLORS.royal}, ${BRAND_COLORS.sky})` }}
          >
            ALTRIX
          </span>
        </span>
      )}
    </span>
  );

  if (!href) return content;
  return (
    <Link href={href} className="inline-flex min-h-10 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {content}
    </Link>
  );
}
