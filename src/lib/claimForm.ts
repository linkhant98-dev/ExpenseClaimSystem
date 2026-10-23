/* The printable "Expense claim form" / "Cash advance request" PDF, with each signer's signature image.
   Built with pdf-lib (pure JavaScript, works on Vercel). Standard PDF fonts only cover Western characters,
   so other characters are replaced (see `safe`). */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { one, q } from './db';
import { getClaimFull } from './claims';
import { getSettings } from './settings';
import type { PublicUser } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const A4 = { w: 595.28, h: 841.89 }, M = 40;
const hex = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const INK = rgb(0.067, 0.118, 0.165), MUTED = rgb(0.35, 0.4, 0.47), LINE = rgb(0.86, 0.9, 0.87), SOFT = rgb(0.957, 0.969, 0.961);

export async function claimFormPdf(user: PublicUser, id: string) {
  const { claim: c } = await getClaimFull(id, user);
  const s = await getSettings();
  const raw = (await one<Row>('SELECT paid_by, user_id FROM claims WHERE id = $1', [id]))!;
  const approvals = await q<Row>('SELECT stage, label, user_id, user_name, note, at FROM claim_approvals WHERE claim_id = $1 ORDER BY stage, at', [id]);

  const doc = await PDFDocument.create();
  doc.setTitle(`${c.claimNo} – ${c.title}`); doc.setAuthor(s.companyName); doc.setCreator(s.appName); doc.setProducer(s.appName);
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const charset = new Set(font.getCharacterSet());
  /** Characters the standard font cannot draw become their closest plain form or "?". */
  const safe = (t: unknown) => String(t ?? '').replace(/[→]/g, '>').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .split('').map((ch) => (charset.has(ch.codePointAt(0)!) ? ch : '?')).join('');
  const brand = hex(/^#[0-9a-f]{6}$/i.test(s.primaryColor) ? s.primaryColor : '#008b47');
  const money = (n: number) => `${s.currency} ${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  const day = (d: string | null | undefined) => (d ? new Date(d.length === 10 ? `${d}T00:00:00Z` : d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: s.timezone }) : '');

  // Images: logo (uploaded or the built-in Sunfix logo) and signatures.
  const embed = async (mime: string, data: Uint8Array): Promise<PDFImage | null> => {
    try { return mime === 'image/png' ? await doc.embedPng(data) : mime === 'image/jpeg' ? await doc.embedJpg(data) : null; } catch { return null; }
  };
  const logoRow = await one<Row>(`SELECT mime, data FROM assets WHERE key = 'logo'`);
  const logo = logoRow ? await embed(logoRow.mime, logoRow.data) : await readFile(join(process.cwd(), 'public', 'sunfix-logo.png')).then((b) => embed('image/png', b)).catch(() => null);
  const signerIds = [raw.user_id, raw.paid_by, ...approvals.map((a) => a.user_id)].filter(Boolean);
  const sigs = new Map<string, PDFImage>();
  for (const r of await q<Row>(`SELECT key, mime, data FROM assets WHERE key = ANY($1)`, [signerIds.map((x) => `sig:${x}`)])) {
    const img = await embed(r.mime, r.data); if (img) sigs.set(r.key.slice(4), img);
  }

  let page: PDFPage = doc.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const text = (t: unknown, x: number, yy: number, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb>; maxW?: number; right?: boolean } = {}) => {
    const size = o.size ?? 9.5, f = o.f ?? font;
    let str = safe(t);
    if (o.maxW) while (str.length > 1 && f.widthOfTextAtSize(str, size) > o.maxW) str = `${str.slice(0, -2)}…`.replace(/……$/, '…');
    if (!charset.has('…'.codePointAt(0)!)) str = str.replace(/…/g, '...');
    const w = f.widthOfTextAtSize(str, size);
    page.drawText(str, { x: o.right ? x - w : x, y: yy, size, font: f, color: o.color ?? INK });
  };
  const newPage = () => { page = doc.addPage([A4.w, A4.h]); y = A4.h - M; };
  const need = (h: number) => { if (y - h < M + 30) newPage(); };

  /* ---- header ---- */
  const kindTitle = c.kind === 'advance' ? 'CASH ADVANCE REQUEST' : c.advanceId ? 'EXPENSE CLAIM & ADVANCE SETTLEMENT' : 'EXPENSE CLAIM FORM';
  if (logo) { const sc = Math.min(130 / logo.width, 34 / logo.height); page.drawImage(logo, { x: M, y: y - logo.height * sc, width: logo.width * sc, height: logo.height * sc }); }
  text(s.companyName, A4.w - M, y - 10, { f: bold, size: 12, right: true });
  text(s.appName, A4.w - M, y - 24, { size: 9, color: MUTED, right: true });
  y -= 52;
  page.drawRectangle({ x: M, y: y - 4, width: A4.w - 2 * M, height: 3, color: brand });
  y -= 26;
  text(kindTitle, M, y, { f: bold, size: 16, color: brand });
  text(c.claimNo, A4.w - M, y, { f: bold, size: 14, right: true });
  y -= 22;

  /* ---- details ---- */
  const statusLabel = c.kind === 'advance' && c.status === 'paid' ? 'Disbursed' : c.status.charAt(0).toUpperCase() + c.status.slice(1);
  const details: [string, string][] = [
    ['Employee', c.userName], ['Department', c.department || '-'],
    [c.kind === 'advance' ? 'Purpose' : 'Claim title', c.title], ['Status', statusLabel],
    ['Submitted', day(c.submittedAt) || 'Not submitted'], [c.kind === 'advance' ? 'Needed by' : 'Items', c.kind === 'advance' ? day(c.neededBy) || '-' : String(c.items?.length ?? 0)],
  ];
  if (c.notes) details.push(['Notes', c.notes], ['', '']);
  const colW = (A4.w - 2 * M) / 2;
  page.drawRectangle({ x: M, y: y - Math.ceil(details.length / 2) * 30 - 8, width: A4.w - 2 * M, height: Math.ceil(details.length / 2) * 30 + 14, color: SOFT });
  y -= 6;
  for (let i = 0; i < details.length; i += 2) {
    for (let k = 0; k < 2; k++) {
      const d = details[i + k]; if (!d || !d[0]) continue;
      text(d[0].toUpperCase(), M + 12 + k * colW, y, { size: 7, color: MUTED, f: bold });
      text(d[1], M + 12 + k * colW, y - 12, { size: 10, maxW: colW - 24 });
    }
    y -= 30;
  }
  y -= 18;

  /* ---- items ---- */
  const cols = [{ t: '#', x: M + 8, w: 18 }, { t: 'Date', x: M + 28, w: 64 }, { t: 'Category', x: M + 96, w: 104 }, { t: 'Description', x: M + 204, w: 220 }, { t: 'Amount', x: A4.w - M - 8, w: 90, right: true }];
  const head = () => {
    page.drawRectangle({ x: M, y: y - 6, width: A4.w - 2 * M, height: 20, color: brand });
    for (const col of cols) text(col.t.toUpperCase(), col.x, y, { size: 7.5, f: bold, color: rgb(1, 1, 1), right: col.right });
    y -= 22;
  };
  need(60); head();
  for (const [i, it] of (c.items ?? []).entries()) {
    if (y < M + 60) { newPage(); head(); }
    if (i % 2) page.drawRectangle({ x: M, y: y - 6, width: A4.w - 2 * M, height: 18, color: SOFT });
    text(i + 1, cols[0].x, y, { size: 8.5, color: MUTED });
    text(day(it.expenseDate), cols[1].x, y, { size: 8.5 });
    text(it.categoryName || '-', cols[2].x, y, { size: 8.5, maxW: cols[2].w });
    text(it.description, cols[3].x, y, { size: 8.5, maxW: cols[3].w });
    text(money(it.amount), cols[4].x, y, { size: 8.5, right: true });
    y -= 18;
  }
  page.drawLine({ start: { x: M, y: y + 8 }, end: { x: A4.w - M, y: y + 8 }, thickness: 0.8, color: LINE });
  y -= 8;
  text(c.kind === 'advance' ? 'Advance requested' : 'Total expenses', A4.w - M - 110, y, { f: bold, size: 10, right: true });
  text(money(c.total), A4.w - M - 8, y, { f: bold, size: 11, right: true });
  y -= 24;

  /* ---- advance settlement ---- */
  if (c.advanceId && c.advanceTotal !== null) {
    need(80);
    const diff = c.total - c.advanceTotal;
    page.drawRectangle({ x: A4.w - M - 260, y: y - 50, width: 260, height: 64, borderColor: brand, borderWidth: 1, color: SOFT });
    text('Total expenses', A4.w - M - 250, y, { size: 9 }); text(money(c.total), A4.w - M - 10, y, { size: 9, right: true });
    y -= 16;
    text(`Less cash advance ${c.advanceNo}`, A4.w - M - 250, y, { size: 9 }); text(`- ${money(c.advanceTotal)}`, A4.w - M - 10, y, { size: 9, right: true });
    y -= 20;
    text(diff >= 0 ? 'Company pays the employee' : 'Employee returns to company', A4.w - M - 250, y, { f: bold, size: 10, color: brand });
    text(money(Math.abs(diff)), A4.w - M - 10, y, { f: bold, size: 10.5, right: true, color: brand });
    y -= 30;
  }

  /* ---- payment ---- */
  if (c.paidAt) {
    need(40);
    const what = c.kind === 'advance' ? 'Disbursed' : c.advanceId ? 'Settled' : 'Paid';
    text(`${what} ${day(c.paidAt)} by ${c.payMethodName}${c.fundName ? ` (${c.fundName})` : ''}${c.payRef ? ` - Ref ${c.payRef}` : ''}${c.paidByName ? ` - processed by ${c.paidByName}` : ''}`, M, y, { size: 9, color: MUTED, maxW: A4.w - 2 * M });
    y -= 22;
  }

  /* ---- signatures ---- */
  interface Box { role: string; name: string; when: string; userId: string | null; note?: string }
  const boxes: Box[] = [{ role: c.kind === 'advance' ? 'Requested by' : 'Claimed by', name: c.userName, when: day(c.submittedAt), userId: raw.user_id }];
  const stages = c.stages.length ? c.stages : [{ label: 'Approved by', kind: 'team' as const }];
  stages.forEach((st, i) => {
    const a = approvals.find((x) => x.stage === i);
    boxes.push({ role: stages.length > 1 ? `Level ${i + 1}: ${st.label}` : 'Approved by', name: a?.user_name ?? (c.status === 'rejected' ? '' : 'Pending'), when: a ? day(a.at) : '', userId: a?.user_id ?? null, note: a?.note });
  });
  boxes.push({ role: c.kind === 'advance' ? 'Disbursed by' : 'Paid by', name: c.paidByName || (c.paidAt ? '' : 'Pending'), when: day(c.paidAt), userId: raw.paid_by });
  const perRow = 3, gap = 12, bw = (A4.w - 2 * M - gap * (perRow - 1)) / perRow, bh = 96;
  need(30 + bh);
  text('SIGNATURES', M, y, { f: bold, size: 9, color: brand }); y -= 14;
  for (let i = 0; i < boxes.length; i += perRow) {
    need(bh + 10);
    boxes.slice(i, i + perRow).forEach((b, k) => {
      const x = M + k * (bw + gap), top = y;
      page.drawRectangle({ x, y: top - bh, width: bw, height: bh, borderColor: LINE, borderWidth: 1 });
      text(b.role.toUpperCase(), x + 8, top - 13, { size: 6.8, f: bold, color: MUTED, maxW: bw - 16 });
      const sig = b.userId ? sigs.get(b.userId) : undefined;
      if (sig && b.name && b.name !== 'Pending') {
        const sc = Math.min((bw - 24) / sig.width, 38 / sig.height);
        page.drawImage(sig, { x: x + 12, y: top - 60, width: sig.width * sc, height: sig.height * sc });
      }
      page.drawLine({ start: { x: x + 8, y: top - 64 }, end: { x: x + bw - 8, y: top - 64 }, thickness: 0.6, color: LINE });
      text(b.name || '-', x + 8, top - 77, { size: 8.5, f: bold, maxW: bw - 16, color: b.name === 'Pending' ? MUTED : INK });
      text(b.when ? `Date: ${b.when}` : 'Date:', x + 8, top - 89, { size: 7.5, color: MUTED });
    });
    y -= bh + 10;
  }
  if (c.status === 'rejected' && c.decisionNote) { need(20); text(`Rejected by ${c.decidedByName}: ${c.decisionNote}`, M, y - 4, { size: 9, color: rgb(0.78, 0.16, 0.16), maxW: A4.w - 2 * M }); }

  /* ---- footer on every page ---- */
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    page = p;
    page.drawLine({ start: { x: M, y: M - 6 }, end: { x: A4.w - M, y: M - 6 }, thickness: 0.5, color: LINE });
    text(`${c.claimNo} - ${s.companyName} - generated ${day(new Date().toISOString())}`, M, M - 18, { size: 7, color: MUTED });
    text(`Page ${i + 1} of ${pages.length}`, A4.w - M, M - 18, { size: 7, color: MUTED, right: true });
  });
  return { bytes: await doc.save(), filename: `${c.claimNo.replace(/[^\w.-]+/g, '-')}.pdf` };
}
