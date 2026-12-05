// Writes public/icon.svg and the PNG icons from the one brand mark (src/lib/brand-mark.ts).
// Run: node scripts/make-icons.mjs   (Node 22.18+ reads the .ts file directly)
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { brandMarkSvg } from '../src/lib/brand-mark.ts';

const out = (f) => fileURLToPath(new URL(`../public/${f}`, import.meta.url));
const png = (svg, size, file) => sharp(Buffer.from(svg), { density: Math.ceil((72 * size) / 64) }).resize(size, size).png().toFile(out(file));

writeFileSync(out('icon.svg'), brandMarkSvg());
await png(brandMarkSvg(), 192, 'icon-192.png');
await png(brandMarkSvg(), 512, 'icon-512.png');
await png(brandMarkSvg({ rounded: false }), 180, 'apple-touch-icon.png');
await png(brandMarkSvg({ rounded: false, scale: 0.78 }), 512, 'icon-maskable-512.png');
// favicon.ico: a 32 px PNG inside an ICO wrapper
const p32 = await sharp(Buffer.from(brandMarkSvg()), { density: 72 }).resize(32, 32).png().toBuffer();
const head = Buffer.alloc(22);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
head.writeUInt8(32, 6); head.writeUInt8(32, 7); head.writeUInt8(0, 8); head.writeUInt8(0, 9);
head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(p32.length, 14); head.writeUInt32LE(22, 18);
writeFileSync(out('favicon.ico'), Buffer.concat([head, p32]));
console.log('icons written');
