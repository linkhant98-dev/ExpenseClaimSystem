/* A tiny PNG writer (RGBA) and a handwriting-like signature drawer, used for demo signatures. */
import { deflateSync } from 'node:zlib';

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };

export function encodePng(w: number, h: number, rgba: Uint8Array) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** A flowing ink scribble that looks like a signature, different for every seed. Transparent background. */
export function signaturePng(seed: number, w = 360, h = 110) {
  let s = seed | 0;
  const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const a = new Float32Array(w * h);
  const stamp = (cx: number, cy: number, rad: number) => {
    for (let y = Math.floor(cy - rad - 1); y <= cy + rad + 1; y++) for (let x = Math.floor(cx - rad - 1); x <= cx + rad + 1; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy), v = Math.max(0, Math.min(1, rad + 0.5 - d));
      if (v > a[y * w + x]) a[y * w + x] = v;
    }
  };
  // Letters: loops of different heights moving right, then a flourish underline.
  const letters = 5 + Math.floor(r() * 4), base = h * 0.62;
  let x = 18, px = x, py = base;
  for (let i = 0; i < letters; i++) {
    const tall = r() < 0.35 ? h * (0.32 + r() * 0.18) : h * (0.14 + r() * 0.12), width = 22 + r() * 22;
    for (let t = 0; t <= 1; t += 0.02) {
      const nx = x + t * width + Math.sin(t * Math.PI * 2) * width * 0.25, ny = base - Math.sin(t * Math.PI) * tall + Math.cos(t * Math.PI * 2) * 4;
      for (let k = 0; k <= 4; k++) stamp(px + ((nx - px) * k) / 4, py + ((ny - py) * k) / 4, 1.3 + (1 - Math.abs(t - 0.5)) * 0.6);
      px = nx; py = ny;
    }
    x += width * (0.75 + r() * 0.2);
  }
  const ux = 14, uw = Math.min(w - 30, x + 10), uy = base + 12 + r() * 8;
  for (let t = 0; t <= 1; t += 0.004) stamp(ux + t * uw, uy - Math.sin(t * Math.PI) * 6 + t * 4, 1.1 + Math.sin(t * Math.PI) * 0.6);
  const px2 = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { px2[i * 4] = 11; px2[i * 4 + 1] = 42; px2[i * 4 + 2] = 107; px2[i * 4 + 3] = Math.round(a[i] * 255); }
  return encodePng(w, h, px2);
}
