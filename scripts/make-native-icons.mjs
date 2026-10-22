// Writes the launcher icons for the native apps (run after `cap add`). Same drawing as make-icons.mjs.
// iOS: one 1024px RGB icon (the App Store rejects icons with an alpha channel).
// Android: legacy, round and adaptive-foreground icons for every density.
import { existsSync, writeFileSync } from 'node:fs';
import { png, tile, full, glyph, circle } from './icon-draw.mjs';

if (existsSync('ios/App/App/Assets.xcassets/AppIcon.appiconset')) {
  writeFileSync('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', png(1024, full, { rgb: true }));
  console.log('iOS icon written');
}
const D = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
if (existsSync('android/app/src/main/res')) {
  for (const [d, k] of Object.entries(D)) {
    const dir = `android/app/src/main/res/mipmap-${d}`;
    writeFileSync(`${dir}/ic_launcher.png`, png(48 * k, tile));
    writeFileSync(`${dir}/ic_launcher_round.png`, png(48 * k, circle));
    // Adaptive icon: 108dp canvas, the glyph sits in the middle 66dp; the background colour is set in values/.
    writeFileSync(`${dir}/ic_launcher_foreground.png`, png(108 * k, (x, y) => glyph(x, y, 0.62)));
  }
  writeFileSync('android/app/src/main/res/values/ic_launcher_background.xml',
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#008B47</color>\n</resources>\n');
  console.log('Android icons written');
}
