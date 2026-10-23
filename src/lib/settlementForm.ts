/* The printed "Advance Settlement Form", laid out like the company's paper form:
   letterhead, title, Name / Position / Claim Date / Period, a table of Sr No | Invoice No | Date | Description | Qty | Amount,
   then Expenses Incurred, Advance Amount and Deposit / Withdraw, and five signature places in two rows.
   Printed from a cash advance (blank rows to fill by hand until it is settled) or from the claim that settles it. */
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { one, q } from './db';
import { getClaim, getClaimFull } from './claims';
import { HttpError } from './http';
import { drawLetterhead, embedImage, letterheadLogo, pdfFonts } from './letterhead';
import { getSettings } from './settings';
import { fmtQty, signersOf, type VoucherData } from './voucher';
import type { Claim, PublicUser } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const BLACK = rgb(0, 0, 0), MUTED = rgb(0.4, 0.4, 0.4);
const PAPER = { Letter: [612, 792], A4: [595.28, 841.89] } as const;

async function signers(c: Claim) {
  const raw = (await one<Row>('SELECT user_id, paid_by FROM claims WHERE id = $1', [c.id]))!;
  const approvals = await q<Row>('SELECT stage, user_id, user_name, at FROM claim_approvals WHERE claim_id = $1 ORDER BY stage, at', [c.id]);
  return signersOf(c, raw, approvals);
}

export async function settlementFormPdf(user: PublicUser, id: string) {
  await getClaimFull(id, user); // access check
  const c = await getClaim(id);
  let adv: Claim, settle: Claim | null = null;
  if (c.kind === 'advance') {
    adv = c;
    const s = await one<Row>(`SELECT id FROM claims WHERE advance_id = $1 AND status <> 'cancelled' ORDER BY (status = 'paid') DESC, created_at DESC LIMIT 1`, [id]);
    if (s) settle = await getClaim(s.id);
  } else if (c.advanceId) {
    settle = c; adv = await getClaim(c.advanceId);
  } else throw new HttpError(400, 'not_advance', 'This claim does not settle a cash advance.');

  const items = settle ? await q<Row>('SELECT invoice_no, expense_date, description, qty, amount FROM claim_items WHERE claim_id = $1 ORDER BY sort, expense_date', [settle.id]) : [];
  const dates = items.map((i) => String(i.expense_date)).sort();
  const sig: VoucherData['signers'] = await signers(settle ?? adv);
  if (!settle) sig.claimant = { userId: adv.userId, name: adv.userName, date: adv.submittedAt };

  const s = await getSettings();
  const doc = await PDFDocument.create();
  doc.setTitle(`${s.settleTitle} ${settle?.claimNo ?? adv.claimNo}`); doc.setAuthor(s.lhCompany || s.companyName); doc.setCreator(s.appName); doc.setProducer(s.appName);
  const { font, bold, safe } = await pdfFonts(doc);
  const logo = await letterheadLogo(doc);
  const sigImgs = new Map<string, PDFImage>();
  const ids = [...new Set(Object.values(sig).map((x) => x?.userId).filter(Boolean))];
  for (const r of await q<Row>(`SELECT key, mime, data FROM assets WHERE key = ANY($1)`, [ids.map((x) => `sig:${x}`)])) {
    const img = await embedImage(doc, r.mime, r.data); if (img) sigImgs.set(r.key.slice(4), img);
  }

  const money = (n: number) => { const t = Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); return n < 0 ? `(${t})` : t; };
  const day = (d: string | null | undefined) => (d ? new Date(d.length === 10 ? `${d}T00:00:00Z` : d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: s.timezone }) : '');
  const [W, H] = PAPER[s.settlePaper] ?? PAPER.Letter;
  const M = 64, tw = W - 2 * M, fs = 9.5, rowH = 22, lw = 0.9;
  const text = (page: PDFPage, t: unknown, x: number, y: number, o: { size?: number; f?: PDFFont; align?: 'left' | 'center' | 'right'; maxW?: number; color?: ReturnType<typeof rgb> } = {}) => {
    const size = o.size ?? fs, ff = o.f ?? font;
    let str = safe(t);
    if (o.maxW) while (str.length > 1 && ff.widthOfTextAtSize(str, size) > o.maxW) str = `${str.slice(0, -4)}...`;
    const w = ff.widthOfTextAtSize(str, size);
    page.drawText(str, { x: o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x, y, size, font: ff, color: o.color ?? BLACK });
  };
  const rect = (page: PDFPage, x1: number, y1: number, x2: number, y2: number) => page.drawRectangle({ x: x1, y: y2, width: x2 - x1, height: y1 - y2, borderColor: BLACK, borderWidth: lw });
  const vline = (page: PDFPage, x: number, y1: number, y2: number) => page.drawLine({ start: { x, y: y1 }, end: { x, y: y2 }, thickness: lw, color: BLACK });

  // Columns: Sr No | Invoice No | Date | Description | Qty | Amount(ks)
  const pc = [0.07, 0.15, 0.135, 0.355, 0.1, 0.19];
  const xs = [M]; for (const p of pc) xs.push(xs[xs.length - 1] + p * tw);
  const heads = ['Sr No', 'Invoice No', 'Date', 'Description', 'Qty', `Amount(${s.currency === 'MMK' ? 'ks' : s.currency})`];

  const top = (page: PDFPage) => {
    let y = drawLetterhead(page, { s, logo, font, bold, safe, margin: M, top: H - 46, scale: 0.92 });
    y -= 22;
    text(page, s.settleTitle, W / 2, y, { f: bold, size: 11.5, align: 'center' });
    text(page, [settle?.claimNo, adv.claimNo].filter(Boolean).join('  /  '), W - M, y, { size: 7.5, align: 'right', color: MUTED });
    y -= 26;
    const field = (label: string, value: string, x: number, yy: number, w: number) => {
      text(page, label, x, yy, { size: fs });
      text(page, value, x + font.widthOfTextAtSize(label, fs) + 5, yy, { size: fs, f: bold, maxW: w - font.widthOfTextAtSize(label, fs) - 8 });
    };
    field('Name:', adv.userName, M + 2, y, tw * 0.32);
    field('Position:', adv.userPosition || adv.department, M + tw * 0.32, y, tw * 0.35);
    field('Claim Date:', day(settle?.submittedAt ?? adv.submittedAt ?? adv.createdAt), M + tw * 0.68, y, tw * 0.32);
    y -= 13;
    field('Period:', dates.length ? (dates[0] === dates.at(-1) ? day(dates[0]) : `${day(dates[0])} - ${day(dates.at(-1))}`) : '', M + tw * 0.68, y, tw * 0.32);
    y -= 14;
    // header row
    rect(page, xs[0], y, xs[6], y - rowH);
    for (const x of xs.slice(1, 6)) vline(page, x, y, y - rowH);
    heads.forEach((h, i) => text(page, h, (xs[i] + xs[i + 1]) / 2, y - rowH / 2 - 3.2, { f: bold, align: 'center', maxW: xs[i + 1] - xs[i] - 4 }));
    return y - rowH;
  };

  const lines = items.map((i) => ({ inv: i.invoice_no, date: day(i.expense_date), desc: i.description, qty: fmtQty(i.qty), amount: i.amount as number }));
  const summaryH = rowH * 1.4 * 3, signH = 150;
  let first = true, n = 0;
  while (first || lines.length) {
    const page = doc.addPage([W, H]);
    let y = top(page);
    const cap = Math.max(1, Math.floor((y - M - summaryH - signH) / rowH));
    const chunk = lines.splice(0, cap);
    const last = lines.length === 0;
    const rows = first && last ? Math.max(chunk.length, Math.min(10, cap)) : chunk.length;
    for (let i = 0; i < rows; i++) {
      const l = chunk[i];
      rect(page, xs[0], y, xs[6], y - rowH);
      for (const x of xs.slice(1, 6)) vline(page, x, y, y - rowH);
      if (l) {
        n++;
        const ty = y - rowH / 2 - 3.2;
        text(page, n, (xs[0] + xs[1]) / 2, ty, { align: 'center' });
        text(page, l.inv, (xs[1] + xs[2]) / 2, ty, { align: 'center', size: fs - 1, maxW: xs[2] - xs[1] - 4 });
        text(page, l.date, (xs[2] + xs[3]) / 2, ty, { align: 'center', size: fs - 0.5 });
        text(page, l.desc, xs[3] + 5, ty, { maxW: xs[4] - xs[3] - 10 });
        text(page, l.qty, (xs[4] + xs[5]) / 2, ty, { align: 'center' });
        text(page, money(l.amount), xs[6] - 6, ty, { align: 'right' });
      }
      y -= rowH;
    }
    first = false;
    if (!last) { text(page, 'Continued on the next page', W - M, y - 12, { size: 8, align: 'right', color: MUTED }); continue; }

    // Expenses Incurred / Advance Amount / Deposit / Withdraw, under Qty and Amount
    const expenses = settle?.total ?? 0, diff = expenses - adv.total, sh = rowH * 1.4;
    rect(page, xs[4], y, xs[6], y - sh); vline(page, xs[5], y, y - sh);
    text(page, 'Expenses', (xs[4] + xs[5]) / 2, y - sh / 2 + 1.5, { f: bold, size: fs - 0.5, align: 'center' });
    text(page, 'Incurred:', (xs[4] + xs[5]) / 2, y - sh / 2 - 9, { f: bold, size: fs - 0.5, align: 'center' });
    text(page, money(expenses), (xs[5] + xs[6]) / 2, y - sh / 2 - 3.2, { f: bold, align: 'center' });
    y -= sh;
    rect(page, xs[4], y, xs[6], y - sh);
    text(page, 'Advance Amount:', xs[4] + 4, y - sh / 2 - 3.2);
    text(page, money(adv.total), xs[6] - 6, y - sh / 2 - 3.2, { align: 'right', f: bold });
    y -= sh;
    rect(page, xs[4], y, xs[6], y - sh);
    // Label on the upper line, amount on the lower line, so the full amount always fits.
    text(page, 'Deposit / Withdraw:', xs[4] + 4, settle && diff !== 0 ? y - 11 : y - sh / 2 - 3.2, { size: fs - 1 });
    // Deposit: the employee pays back unused advance. Withdraw: the company pays the employee the extra.
    if (settle) text(page, diff === 0 ? '-' : `${diff < 0 ? 'Deposit' : 'Withdraw'} ${money(Math.abs(diff))}`, xs[6] - 6, diff === 0 ? y - sh / 2 - 3.2 : y - sh + 6, { align: 'right', f: bold, size: fs - 0.5, maxW: xs[6] - xs[4] - 10 });
    y -= sh;

    // Signatures: three on the first row (left, centre, right), the rest on a second row.
    const signers = s.settleSigners;
    const rowsOf = [signers.slice(0, 3), signers.slice(3)].filter((r) => r.length);
    let sy = Math.max(M + 50, y - 62);
    for (const row of rowsOf) {
      const pos = row.length === 3 ? [M + tw * 0.08, M + tw / 2, M + tw * 0.92] : row.length === 2 ? [M + tw * 0.27, M + tw * 0.73] : [M + tw / 2];
      row.forEach((sg, i) => {
        const cx = pos[i], who = sg.who !== 'none' ? sig[sg.who] : undefined;
        const img = s.voucherSignatures && who?.userId ? sigImgs.get(who.userId) : undefined;
        if (img) { const sc = Math.min(110 / img.width, 34 / img.height, 1); page.drawImage(img, { x: cx - (img.width * sc) / 2, y: sy + 13, width: img.width * sc, height: img.height * sc }); }
        text(page, sg.label, cx, sy, { f: bold, size: 10.5, align: 'center', maxW: tw / 3 });
        if (who?.name) text(page, `${who.name}${who.date ? ` - ${day(who.date)}` : ''}`, cx, sy - 11, { size: 7, align: 'center', color: MUTED, maxW: tw / 3 });
      });
      sy -= 66;
    }
  }
  return { bytes: await doc.save(), filename: `Advance-Settlement-${(settle?.claimNo ?? adv.claimNo).replace(/[^\w.-]+/g, '-')}.pdf` };
}
