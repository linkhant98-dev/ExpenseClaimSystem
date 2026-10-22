// Draws the app icon (Sunfix-green tile with a white receipt) as PNGs, no image libraries needed.
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };

/** Draws `inside(u, v)` (0..1 coordinates → [r,g,b] or null for transparent) into a PNG.
 *  opts: rgb (no alpha channel), height (default square), samples (supersampling per axis, default 4). */
export function png(size, inside, opts = {}) {
  const W = size, H = opts.height ?? size, ch = opts.rgb ? 3 : 4, S = opts.samples ?? 4;
  const raw = Buffer.alloc(H * (W * ch + 1));
  for (let y = 0; y < H; y++) {
    raw[y * (W * ch + 1)] = 0;
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const px = inside((x + (sx + .5) / S) / W, (y + (sy + .5) / S) / H);
        if (px) { r += px[0]; g += px[1]; b += px[2]; a += 255; }
      }
      const n = S * S, o = y * (W * ch + 1) + 1 + x * ch;
      const al = a / n;
      raw[o] = al ? Math.round(r / (a / 255)) : 0; raw[o + 1] = al ? Math.round(g / (a / 255)) : 0; raw[o + 2] = al ? Math.round(b / (a / 255)) : 0;
      if (ch === 4) raw[o + 3] = Math.round(al);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = ch === 4 ? 6 : 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const INDIGO = [0, 139, 71], WHITE = [255, 255, 255], SOFT = [159, 217, 182]; // Sunfix green (name kept for the drawing code)
function roundRect(x, y, x0, y0, x1, y1, rad) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + rad), x1 - rad), cy = Math.min(Math.max(y, y0 + rad), y1 - rad);
  return (x - cx) ** 2 + (y - cy) ** 2 <= rad * rad;
}
/** The receipt, drawn in a 0..1 box scaled by k around the centre. */
export function glyph(x, y, k) {
  const u = (x - .5) / k + .5, v = (y - .5) / k + .5;
  const L = .27, R = .73, T = .2, B = .8;
  // zigzag bottom edge
  const teeth = 5, w = (R - L) / teeth, t = ((u - L) % w) / w, zig = B - .045 * (1 - Math.abs(t * 2 - 1));
  const inPaper = u >= L && u <= R && v >= T && v <= zig && roundRect(u, v, L, T, R, B + 1, .05);
  if (!inPaper) return null;
  const line = (yy, x0, x1) => v >= yy - .022 && v <= yy + .022 && u >= x0 && u <= x1;
  if (line(.36, .35, .65) || line(.47, .35, .65) || line(.58, .35, .53)) return INDIGO;
  if (line(.69, .35, .65)) return SOFT;
  return WHITE;
}
export const tile = (x, y) => glyph(x, y, 1) || (roundRect(x, y, 0, 0, 1, 1, .22) ? INDIGO : null);
export const full = (x, y) => glyph(x, y, .78) || INDIGO; // maskable / iOS: full-bleed square, glyph in the safe zone

export const circle = (x, y) => glyph(x, y, 0.8) || ((x - .5) ** 2 + (y - .5) ** 2 <= .25 ? INDIGO : null);
