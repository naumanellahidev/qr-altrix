// QR ALTRIX icons (owner, 5 Dec 2026): the real AltRix "A" favicon (scripts/assets/altrix-a.png, from AltRix
// public/altrix-icon.png) on a deep-navy tile, with a QR code fitted into the open space of the A under its swoosh.
// Writes every icon file the site uses. Run: node scripts/make-icons.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const pub = (f) => here(`../public/${f}`);

// The QR fitted into the A: x 462-602, y 712-852 of the 1024 px artwork is open (measured from the PNG's alpha).
const QR = { x: 462, y: 712, size: 140 };
function qrGlyph(size) {
  const u = size / 14; // a 14 x 14 module grid
  const finder = (cx, cy) =>
    `<path fill-rule="evenodd" d="M${cx * u} ${cy * u}h${5 * u}v${5 * u}h${-5 * u}z M${(cx + 1) * u} ${(cy + 1) * u}v${3 * u}h${3 * u}v${-3 * u}z"/>` +
    `<rect x="${(cx + 1.8) * u}" y="${(cy + 1.8) * u}" width="${1.4 * u}" height="${1.4 * u}"/>`;
  const dots = [[6, 0], [7, 2], [6, 4], [9, 6], [11, 6], [6, 6], [7, 7], [9, 8], [12, 8], [10, 9], [6, 9], [8, 10], [11, 11], [9, 12], [13, 12], [7, 13], [12, 13], [0, 6], [2, 7], [4, 6], [1, 8], [3, 8]];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<defs><filter id="g" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${u * 0.9}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
<g fill="#E0F2FE" filter="url(#g)">${finder(0, 0)}${finder(9, 0)}${finder(0, 9)}${dots.map(([x, y]) => `<rect x="${x * u + u * 0.08}" y="${y * u + u * 0.08}" width="${u * 0.84}" height="${u * 0.84}" rx="${u * 0.15}"/>`).join('')}</g>
</svg>`;
}

const tile = (size, rounded) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#13286E"/><stop offset="1" stop-color="#0A1647"/></linearGradient>
<radialGradient id="gl" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="#2563EB" stop-opacity=".45"/><stop offset="1" stop-color="#2563EB" stop-opacity="0"/></radialGradient></defs>
<rect width="64" height="64" rx="${rounded ? 14 : 0}" fill="url(#bg)"/><circle cx="32" cy="35" r="30" fill="url(#gl)"/></svg>`;

// The A with the QR in it, 1024 px, transparent.
const art = await sharp(here('./assets/altrix-a.png'))
  .composite([{ input: Buffer.from(qrGlyph(QR.size)), left: QR.x, top: QR.y }])
  .png()
  .toBuffer();

/** The artwork on a tile; `fill` = share of the tile the 1024 artwork covers (it has its own transparent margin). */
async function icon(size, { rounded = true, fill = 1.08 } = {}) {
  const inner = Math.round(size * fill);
  let a = await sharp(art).resize(inner, inner).png().toBuffer();
  let off = Math.round((size - inner) / 2);
  if (off < 0) {
    a = await sharp(a).extract({ left: -off, top: -off, width: size, height: size }).png().toBuffer();
    off = 0;
  }
  return sharp(Buffer.from(tile(size, rounded))).resize(size, size).composite([{ input: a, left: off, top: off }]).png().toBuffer();
}

const save = async (buf, file) => writeFileSync(pub(file), await buf);
await save(icon(512), 'icon-512.png');
await save(icon(192), 'icon-192.png');
await save(icon(180, { rounded: false }), 'apple-touch-icon.png');
await save(icon(512, { rounded: false, fill: 0.86 }), 'icon-maskable-512.png');
// favicon.ico: 32 px and 16 px PNGs in one ICO
const sizes = [32, 16];
const pngs = await Promise.all(sizes.map((s) => icon(s, { fill: 1.15 })));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  head.writeUInt8(s, e); head.writeUInt8(s, e + 1); head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(pngs[i].length, e + 8); head.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
writeFileSync(pub('favicon.ico'), Buffer.concat([head, ...pngs]));
console.log('icons written');
