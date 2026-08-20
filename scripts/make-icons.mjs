// Generates the extension icons as PNGs so the repo carries no binary assets.
// Run automatically by `npm run build`.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const SIZES = [16, 32, 48, 128];
const BLUE = [10, 102, 194];
const WHITE = [255, 255, 255];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 0);
  return Buffer.concat([head, data, crc]);
}

function png(size, sample) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(size * stride);

  for (let y = 0; y < size; y++) {
    let offset = y * stride + 1; // leading byte is the row filter (0 = none)
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = sample(x, y);
      raw[offset++] = r;
      raw[offset++] = g;
      raw[offset++] = b;
      raw[offset++] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // truecolour with alpha

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Shapes are described on a 16x16 grid and scaled to each icon size. */
const rect = (x, y, x2, y2) => (u, v) => u >= x && u <= x2 && v >= y && v <= y2;
const circle = (cx, cy, r) => (u, v) => (u - cx) ** 2 + (v - cy) ** 2 <= r * r;

const rounded = (r) => (u, v) => {
  const cx = Math.min(Math.max(u, r), 16 - r);
  const cy = Math.min(Math.max(v, r), 16 - r);
  return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
};

const GLYPH = [
  circle(4.2, 4.1, 1.55), // dot of the "i"
  rect(2.9, 6.2, 5.5, 13.3), // stem of the "i"
  rect(7.1, 6.2, 9.5, 13.3), // stem of the "n"
  rect(9.5, 6.2, 13.4, 9.0), // arch of the "n"
  rect(11.0, 9.0, 13.4, 13.3), // leg of the "n"
];

const background = rounded(3.2);
const inGlyph = (u, v) => GLYPH.some((shape) => shape(u, v));

/** 4x4 supersampling keeps the 16px icon from looking chewed. */
function sampler(size) {
  const scale = 16 / size;
  const steps = [0.125, 0.375, 0.625, 0.875];

  return (x, y) => {
    let inside = 0;
    let glyph = 0;
    for (const dy of steps) {
      for (const dx of steps) {
        const u = (x + dx) * scale;
        const v = (y + dy) * scale;
        if (!background(u, v)) continue;
        inside++;
        if (inGlyph(u, v)) glyph++;
      }
    }

    const total = steps.length ** 2;
    if (!inside) return [0, 0, 0, 0];

    const mix = glyph / inside;
    const color = BLUE.map((c, i) => Math.round(c + (WHITE[i] - c) * mix));
    return [...color, Math.round((inside / total) * 255)];
  };
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  writeFileSync(join(OUT_DIR, `icon-${size}.png`), png(size, sampler(size)));
}
console.log(`icons: wrote ${SIZES.length} files to public/icons`);
