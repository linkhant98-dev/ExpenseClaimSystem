// Writes the launcher icons and splash screens for the native apps (run after `cap add`). Same drawing as make-icons.mjs.
// iOS: one 1024px RGB icon (the App Store rejects icons with an alpha channel) and the 2732px splash.
// Android: legacy, round and adaptive-foreground icons for every density, and splash images for every size.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { png, tile, full, glyph, circle } from './icon-draw.mjs';

/** Minimal PNG reader for 8-bit RGB/RGBA, non-interlaced (enough for the Sunfix logo). */
function readPng(path) {
  const b = readFileSync(path);
  let w = 0, h = 0, type = 0;
  const idat = [];
  for (let o = 8; o < b.length;) {
    const len = b.readUInt32BE(o), kind = b.toString('ascii', o + 4, o + 8), data = b.subarray(o + 8, o + 8 + len);
    if (kind === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); type = data[9]; if (data[8] !== 8 || data[12]) throw new Error('unsupported PNG'); }
    if (kind === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  const ch = type === 6 ? 4 : type === 2 ? 3 : 0;
  if (!ch) throw new Error('unsupported PNG colour type');
  const raw = inflateSync(Buffer.concat(idat)), stride = w * ch, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[y * stride + x - ch] : 0, up = y ? px[(y - 1) * stride + x] : 0, c = y && x >= ch ? px[(y - 1) * stride + x - ch] : 0;
      const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
      const pred = [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][f];
      px[y * stride + x] = (src[x] + pred) & 255;
    }
  }
  return { w, h, ch, px };
}

const logo = readPng('public/sunfix-logo.png');
/** White screen with the Sunfix logo in the middle, the logo `share` of the shorter side wide. */
const splash = (W, H, share = 0.5) => {
  const lw = Math.min(W, H) * share, lh = lw * logo.h / logo.w, x0 = (W - lw) / 2, y0 = (H - lh) / 2;
  return (u, v) => {
    const x = (u * W - x0) / lw, y = (v * H - y0) / lh;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) return [255, 255, 255];
    const i = (Math.floor(y * logo.h) * logo.w + Math.floor(x * logo.w)) * logo.ch;
    const al = logo.ch === 4 ? logo.px[i + 3] / 255 : 1;
    return [0, 1, 2].map((k) => Math.round(logo.px[i + k] * al + 255 * (1 - al)));
  };
};
const pngWH = (W, H, inside) => png(W, inside, { rgb: true, height: H, samples: 2 });

if (existsSync('ios/App/App/Assets.xcassets/AppIcon.appiconset')) {
  writeFileSync('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', png(1024, full, { rgb: true }));
  const sp = pngWH(2732, 2732, splash(2732, 2732, 0.32));
  for (const n of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) writeFileSync(`ios/App/App/Assets.xcassets/Splash.imageset/${n}`, sp);
  console.log('iOS icon and splash written');
}
const D = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const SPLASH = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };
if (existsSync('android/app/src/main/res')) {
  const res = 'android/app/src/main/res';
  for (const [d, k] of Object.entries(D)) {
    writeFileSync(`${res}/mipmap-${d}/ic_launcher.png`, png(48 * k, tile));
    writeFileSync(`${res}/mipmap-${d}/ic_launcher_round.png`, png(48 * k, circle));
    // Adaptive icon: 108dp canvas, the glyph sits in the middle 66dp; the background colour is set in values/.
    writeFileSync(`${res}/mipmap-${d}/ic_launcher_foreground.png`, png(108 * k, (x, y) => glyph(x, y, 0.62)));
    const [w, h] = SPLASH[d];
    writeFileSync(`${res}/drawable-port-${d}/splash.png`, pngWH(w, h, splash(w, h, 0.55)));
    writeFileSync(`${res}/drawable-land-${d}/splash.png`, pngWH(h, w, splash(h, w, 0.55)));
  }
  writeFileSync(`${res}/drawable/splash.png`, pngWH(480, 320, splash(480, 320, 0.55)));
  writeFileSync(`${res}/values/ic_launcher_background.xml`,
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#008B47</color>\n</resources>\n');
  console.log('Android icons and splash written');
}
