// Web icons. Usage: node scripts/make-icons.mjs → public/icon-192.png, icon-512.png, icon-1024.png, icon-maskable-512.png
import { writeFileSync } from 'node:fs';
import { png, tile, full } from './icon-draw.mjs';

writeFileSync('public/icon-192.png', png(192, tile));
writeFileSync('public/icon-512.png', png(512, tile));
writeFileSync('public/icon-maskable-512.png', png(512, full));
writeFileSync('public/icon-1024.png', png(1024, full));
console.log('icons written');
