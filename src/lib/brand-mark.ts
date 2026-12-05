/**
 * The QR ALTRIX mark (owner, 5 Dec 2026: "AltRix brand se relevant"): the AltRix "A" — two crystal-blue legs with
 * the AltRix swoosh in place of the crossbar — on a deep-navy tile, with a QR finder square in the corner.
 * The one source for the logo in the app (components/brand.tsx), the share image and every icon file
 * (scripts/make-icons.mjs writes public/icon.svg and the PNGs from it). Plain string, no React, so Node can run it.
 */
export const BRAND_COLORS = { navy: '#0A1647', royal: '#1D4ED8', sky: '#38BDF8', ice: '#E0F2FE' };

export function brandMarkSvg(opts: { rounded?: boolean; scale?: number; id?: string } = {}): string {
  const { rounded = true, scale = 1, id = 'qa' } = opts;
  const t = (64 - 64 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
<defs>
<linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#13286E"/><stop offset="1" stop-color="${BRAND_COLORS.navy}"/></linearGradient>
<linearGradient id="${id}-l" x1="0" y1="1" x2="0.4" y2="0"><stop offset="0" stop-color="#2563EB"/><stop offset="1" stop-color="#7DD3FC"/></linearGradient>
<linearGradient id="${id}-r" x1="0" y1="0" x2="0.5" y2="1"><stop offset="0" stop-color="#3B82F6"/><stop offset="1" stop-color="#1E3A8A"/></linearGradient>
<linearGradient id="${id}-s" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#38BDF8"/><stop offset="1" stop-color="#F0F9FF"/></linearGradient>
<radialGradient id="${id}-glow" cx="0.5" cy="0.55" r="0.5"><stop offset="0" stop-color="#3B82F6" stop-opacity="0.55"/><stop offset="1" stop-color="#3B82F6" stop-opacity="0"/></radialGradient>
</defs>
<rect width="64" height="64" rx="${rounded ? 15 : 0}" fill="url(#${id}-bg)"/>
<g transform="translate(${t} ${t}) scale(${scale})">
<circle cx="33" cy="36" r="26" fill="url(#${id}-glow)"/>
<path fill="${BRAND_COLORS.ice}" fill-rule="evenodd" d="M8 8h12v12H8zM10.4 10.4v7.2h7.2v-7.2zM12.2 12.2h3.6v3.6h-3.6z"/>
<path fill="#7DD3FC" d="M41.5 8.5h2.8v2.8h-2.8zM45.6 8.5h2.8v2.8h-2.8zM41.5 12.6h2.8v2.8h-2.8z"/>
<path fill="url(#${id}-l)" d="M28 8h4.5v13.5L21.2 55H11.8z"/>
<path fill="url(#${id}-r)" d="M32.5 8H37l16 47h-9.4L32.5 21.5z"/>
<path fill="#BAE6FD" opacity=".55" d="M28 8h4.5l-.6 2.2h-3.3z"/>
<path fill="#93C5FD" opacity=".35" d="M37 8l16 47h-1.6L36 8z"/>
<path fill="url(#${id}-s)" d="M6 47.5C17 38 30 41.5 41 34.5c6.6-4.2 10.6-10 13.2-17.5 1.2 9.6-2.8 17.4-10.4 22.6C32.6 47.3 19.6 42.2 6 47.5z"/>
</g>
</svg>`;
}
