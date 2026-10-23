/* The company letterhead on printed forms, set in Settings → Letterhead & forms:
   logo on the left; on the right a coloured banner with the company name, then address, phone and email; a thick rule below. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { StandardFonts, rgb, type PDFDocument, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { one } from './db';
import type { Settings } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export const hex = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const INK = rgb(0, 0, 0);

export async function embedImage(doc: PDFDocument, mime: string, data: Uint8Array): Promise<PDFImage | null> {
  try { return mime === 'image/png' ? await doc.embedPng(data) : mime === 'image/jpeg' ? await doc.embedJpg(data) : null; } catch { return null; }
}

/** The letterhead logo, else the app logo, else the built-in Sunfix logo. */
export async function letterheadLogo(doc: PDFDocument) {
  const r = await one<Row>(`SELECT mime, data FROM assets WHERE key IN ('lh-logo', 'logo') ORDER BY key = 'lh-logo' DESC LIMIT 1`);
  if (r) return embedImage(doc, r.mime, r.data);
  return readFile(join(process.cwd(), 'public', 'sunfix-logo.png')).then((b) => embedImage(doc, 'image/png', b)).catch(() => null);
}

/** Fonts plus `safe` (characters the standard PDF fonts cannot draw become "?"). */
export async function pdfFonts(doc: PDFDocument) {
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const charset = new Set(font.getCharacterSet());
  const safe = (t: unknown) => String(t ?? '').replace(/[→]/g, '>').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-')
    .split('').map((ch) => (ch === '\n' || charset.has(ch.codePointAt(0)!) ? ch : '?')).join('');
  return { font, bold, safe };
}

/** Draws the letterhead across the top of `page`; returns the y just below the rule. */
export function drawLetterhead(page: PDFPage, o: { s: Settings; logo: PDFImage | null; font: PDFFont; bold: PDFFont; safe: (t: unknown) => string; margin: number; top: number; scale?: number }) {
  const { s, logo, font, bold, safe } = o;
  const k = o.scale ?? 1, W = page.getWidth(), M = o.margin;
  const colour = hex(/^#[0-9a-f]{6}$/i.test(s.lhColor) ? s.lhColor : /^#[0-9a-f]{6}$/i.test(s.primaryColor) ? s.primaryColor : '#008b47');
  const right = M + (W - 2 * M) * 0.46, rw = W - M - right;
  const lines = [...s.lhAddress.split(/\r?\n/), s.lhPhone && `Ph- ${s.lhPhone}`, s.lhEmail && `E mail: ${s.lhEmail}`].map((l) => (l || '').trim()).filter(Boolean);
  const size = 9.5 * k, lead = 12 * k;
  // Banner with the company name (rounded on the right, like the printed letterhead).
  const bh = 26 * k;
  const name = safe(s.lhCompany || s.companyName);
  if (name) {
    const r = 6 * k;
    page.drawSvgPath(`M0 0 H${rw - r} Q${rw} 0 ${rw} ${r} V${bh - r} Q${rw} ${bh} ${rw - r} ${bh} H0 Z`, { x: right, y: o.top, color: colour });
    let ns = 13 * k;
    while (ns > 7 && bold.widthOfTextAtSize(name, ns) > rw - 16 * k) ns -= 0.5;
    page.drawText(name, { x: right + 8 * k, y: o.top - bh / 2 - ns * 0.35, size: ns, font: bold, color: rgb(1, 1, 1) });
  }
  let y = o.top - (name ? bh : 0) - 12 * k;
  for (const l of lines) {
    let t = safe(l), fs = size;
    while (fs > 6 && font.widthOfTextAtSize(t, fs) > rw) fs -= 0.25;
    if (font.widthOfTextAtSize(t, fs) > rw) while (t.length > 3 && font.widthOfTextAtSize(`${t}...`, fs) > rw) t = t.slice(0, -1);
    page.drawText(t, { x: right, y, size: fs, font, color: INK });
    y -= lead;
  }
  const blockH = o.top - (y + lead) + 4 * k;
  // Logo centred in the left part, as tall as the block allows.
  if (logo) {
    const lw = right - M - 20 * k, lh = Math.min(blockH, 60 * k);
    const sc = Math.min(lw * 0.75 / logo.width, lh / logo.height);
    const w = logo.width * sc, h = logo.height * sc;
    page.drawImage(logo, { x: M + (right - M - w) / 2, y: o.top - blockH / 2 - h / 2, width: w, height: h });
  }
  const ruleY = o.top - Math.max(blockH, 40 * k) - 10 * k;
  page.drawLine({ start: { x: M, y: ruleY }, end: { x: W - M, y: ruleY }, thickness: 2.2 * k, color: INK });
  return ruleY - 6 * k;
}
