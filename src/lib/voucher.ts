/* The printed DEBIT VOUCHER, laid out like the company's paper voucher:
   letterhead, title, No / Name / Date, a table of Sr No | Particular | Qty | Amount with Total Amount, and signature places
   (Cashier, Chief Accountant, Manager by default). Letterhead, title, signers, Qty column and paper size are set in Settings. */
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { one, q } from './db';
import { getClaim, getClaimFull } from './claims';
import { HttpError } from './http';
import { drawLetterhead, embedImage, letterheadLogo, pdfFonts } from './letterhead';
import { canSeeFund, getFund } from './petty';
import { monthRange } from './cashbook';
import { getSettings } from './settings';
import type { Claim, PublicUser, Settings, SignerWho } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export interface VoucherData {
  no: string; name: string; date: string | null;
  lines: { particular: string; qty: string; amount: number }[];
  total: number;
  signers: Partial<Record<SignerWho, { userId: string | null; name: string; date: string | null }>>;
}

const BLACK = rgb(0, 0, 0), MUTED = rgb(0.4, 0.4, 0.4);
const PAPER = { A5: [595.28, 419.53], A4: [595.28, 841.89] } as const;

/** What one claim, advance or cash book line prints as. */
async function voucherData(id: string): Promise<VoucherData> {
  const c = await getClaim(id);
  const raw = (await one<Row>('SELECT user_id, paid_by FROM claims WHERE id = $1', [id]))!;
  const items = await q<Row>('SELECT description, qty, amount FROM claim_items WHERE claim_id = $1 ORDER BY sort, expense_date', [id]);
  const approvals = await q<Row>('SELECT stage, user_id, user_name, at FROM claim_approvals WHERE claim_id = $1 ORDER BY stage, at', [id]);
  // An advance's lines are what the money is for; an old single-line advance shows its purpose.
  const lines = c.kind === 'advance' && items.length <= 1
    ? [{ particular: `Cash advance - ${c.title}`, qty: '1', amount: c.total }]
    : items.map((i) => ({ particular: i.description, qty: fmtQty(i.qty), amount: i.amount }));
  let total = c.total;
  if (c.kind === 'claim' && c.advanceId && c.advanceTotal !== null) {
    lines.push({ particular: `Less: cash advance ${c.advanceNo}`, qty: '', amount: -c.advanceTotal });
    total = c.total - c.advanceTotal;
  }
  return {
    no: c.claimNo, name: c.userName, date: c.paidAt || c.decidedAt || c.submittedAt || c.createdAt, lines, total,
    signers: signersOf(c, raw, approvals),
  };
}

export const fmtQty = (n: unknown) => { const v = Number(n ?? 1); return Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '1'; };

/** Who signed what on a claim: the employee, each approval level, and whoever paid it. */
export function signersOf(c: Claim, raw: Row, approvals: Row[]): VoucherData['signers'] {
  const at = (a?: Row) => (a ? { userId: a.user_id, name: a.user_name, date: a.at instanceof Date ? a.at.toISOString() : a.at } : undefined);
  const level = (n: number) => at(approvals.filter((a) => a.stage === n).at(-1));
  const levels = c.stages.length;
  return {
    claimant: { userId: raw.user_id, name: c.userName, date: c.submittedAt },
    // With one approval level that person is the final approver; "approver" is the first of two or more levels.
    approver: levels > 1 ? level(0) : undefined,
    final: level(Math.max(0, levels - 1)),
    level1: level(0), level2: level(1), level3: level(2),
    cashier: c.paidAt ? { userId: raw.paid_by, name: c.paidByName, date: c.paidAt } : undefined,
  };
}

class Builder {
  constructor(private doc: PDFDocument, private s: Settings, private f: { font: PDFFont; bold: PDFFont; safe: (t: unknown) => string }, private logo: PDFImage | null, private sigs: Map<string, PDFImage>) {}
  private money = (n: number) => { const t = Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); return n < 0 ? `(${t})` : t; };
  private day = (d: string | null | undefined) => (d ? new Date(d.length === 10 ? `${d}T00:00:00Z` : d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: this.s.timezone }) : '');

  add(v: VoucherData) {
    const s = this.s, { font, bold, safe } = this.f;
    const [W, H] = PAPER[s.voucherPaper] ?? PAPER.A5;
    const small = s.voucherPaper !== 'A4', k = small ? 0.78 : 1, M = small ? 34 : 44;
    const rowH = small ? 17 : 22, fs = small ? 9 : 10.5;
    const signH = small ? 62 : 90;
    const text = (page: PDFPage, t: unknown, x: number, y: number, o: { size?: number; f?: PDFFont; align?: 'left' | 'center' | 'right'; maxW?: number; color?: ReturnType<typeof rgb> } = {}) => {
      const size = o.size ?? fs, ff = o.f ?? font;
      let str = safe(t);
      if (o.maxW) while (str.length > 1 && ff.widthOfTextAtSize(str, size) > o.maxW) str = `${str.slice(0, -4)}...`;
      const w = ff.widthOfTextAtSize(str, size);
      page.drawText(str, { x: o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x, y, size, font: ff, color: o.color ?? BLACK });
    };
    // Columns: Sr No | Particular | Qty | Amount
    const tw = W - 2 * M, cSr = tw * 0.1, cQty = s.voucherQty ? tw * 0.14 : 0, cAmt = tw * 0.22, cPart = tw - cSr - cQty - cAmt;
    const xs = [M, M + cSr, M + cSr + cPart, M + cSr + cPart + cQty, W - M];
    const box = (page: PDFPage, x1: number, y1: number, x2: number, y2: number) => page.drawRectangle({ x: x1, y: y2, width: x2 - x1, height: y1 - y2, borderColor: BLACK, borderWidth: small ? 0.9 : 1.2 });

    const pageTop = (page: PDFPage) => {
      let y = drawLetterhead(page, { s, logo: this.logo, font, bold, safe, margin: M, top: H - M + 6, scale: k });
      y -= small ? 16 : 24;
      text(page, s.voucherTitle, W / 2, y, { size: small ? 11.5 : 14, align: 'center' });
      y -= small ? 22 : 32;
      // No ____  Name ____  Date ____
      const field = (label: string, value: string, x: number, w: number) => {
        text(page, label, x, y, { size: fs + 0.5 });
        const lx = x + font.widthOfTextAtSize(label, fs + 0.5) + 4;
        page.drawLine({ start: { x: lx, y: y - 2.5 }, end: { x: x + w, y: y - 2.5 }, thickness: 0.7, color: BLACK });
        text(page, value, lx + 4, y + 1, { size: fs, f: bold, maxW: x + w - lx - 6 });
      };
      field('No', v.no, M + 2, tw * 0.22);
      field('Name', v.name, M + tw * 0.27, tw * 0.36);
      field('Date', this.day(v.date), M + tw * 0.7, tw * 0.3);
      y -= small ? 16 : 22;
      // header row
      box(page, xs[0], y, xs[4], y - rowH - 3);
      for (const x of xs.slice(1, 4)) if (x > xs[0] && x < xs[4]) page.drawLine({ start: { x, y }, end: { x, y: y - rowH - 3 }, thickness: small ? 0.9 : 1.2, color: BLACK });
      const hy = y - rowH + 3;
      text(page, 'Sr No', (xs[0] + xs[1]) / 2, hy, { align: 'center' });
      text(page, 'Particular', (xs[1] + xs[2]) / 2, hy, { align: 'center' });
      if (s.voucherQty) text(page, 'Qty', (xs[2] + xs[3]) / 2, hy, { align: 'center' });
      text(page, `Amount (${s.currency})`, (xs[3] + xs[4]) / 2, hy, { align: 'center' });
      return y - rowH - 3;
    };

    // Claimant Name and Claimant Signature, always printed beside the total.
    const claimantH = small ? 46 : 60;
    const bottomReserve = M + signH + rowH + 6 + claimantH;
    const lines = [...v.lines];
    let first = true;
    while (first || lines.length) {
      const page = this.doc.addPage([W, H]);
      let y = pageTop(page);
      const cap = Math.max(1, Math.floor((y - bottomReserve) / rowH));
      const chunk = lines.splice(0, cap);
      const last = lines.length === 0;
      const minRows = first && last ? Math.min(cap, 5) : chunk.length;
      const startNo = v.lines.length - lines.length - chunk.length;
      for (let i = 0; i < Math.max(minRows, chunk.length); i++) {
        const l = chunk[i];
        box(page, xs[0], y, xs[4], y - rowH);
        for (const x of xs.slice(1, 4)) if (x > xs[0] && x < xs[4]) page.drawLine({ start: { x, y }, end: { x, y: y - rowH }, thickness: small ? 0.9 : 1.2, color: BLACK });
        if (l) {
          const ty = y - rowH + (rowH - fs) / 2 + 1.5;
          text(page, startNo + i + 1, (xs[0] + xs[1]) / 2, ty, { align: 'center' });
          text(page, l.particular, xs[1] + 6, ty, { maxW: xs[2] - xs[1] - 12 });
          if (s.voucherQty) text(page, l.qty, (xs[2] + xs[3]) / 2, ty, { align: 'center' });
          text(page, this.money(l.amount), xs[4] - 8, ty, { align: 'right' });
        }
        y -= rowH;
      }
      if (!last) { text(page, 'Continued on the next page', W - M, y - 12, { size: fs - 1.5, align: 'right', color: MUTED }); first = false; continue; }
      // Total Amount, under Qty + Amount (or the right end of Particular when there is no Qty column)
      const tx = s.voucherQty ? xs[2] : xs[3] - Math.min(110, cPart / 2);
      box(page, tx, y, xs[4], y - rowH - 3);
      page.drawLine({ start: { x: xs[3], y }, end: { x: xs[3], y: y - rowH - 3 }, thickness: small ? 0.9 : 1.2, color: BLACK });
      const ty = y - rowH + (rowH - fs) / 2;
      text(page, 'Total Amount', (tx + xs[3]) / 2, ty, { align: 'center', maxW: xs[3] - tx - 6 });
      text(page, this.money(v.total), xs[4] - 8, ty, { align: 'right', f: bold });
      // Claimant Name / Claimant Signature (left of the total)
      {
        const cw = tx - M - 16, lab = fs + 0.5;
        const field = (label: string, yy: number) => {
          text(page, label, M + 2, yy, { size: lab });
          const lx = M + 2 + font.widthOfTextAtSize(label, lab) + 6;
          page.drawLine({ start: { x: lx, y: yy - 2.5 }, end: { x: M + cw, y: yy - 2.5 }, thickness: 0.7, color: BLACK });
          return lx;
        };
        const c = v.signers.claimant;
        const ny = y - fs - 6;
        const nx = field('Claimant Name:', ny);
        if (c?.name) text(page, c.name, nx + 4, ny + 1, { size: fs, f: bold, maxW: M + cw - nx - 8 });
        const sy = ny - (small ? 30 : 40);
        const sx = field('Claimant Signature:', sy);
        const img = s.voucherSignatures && c?.userId ? this.sigs.get(c.userId) : undefined;
        if (img) {
          const sc = Math.min((M + cw - sx - 10) / img.width, (small ? 24 : 32) / img.height, 1);
          page.drawImage(img, { x: sx + 6, y: sy - 1, width: img.width * sc, height: img.height * sc });
        }
        if (c?.date) text(page, this.day(c.date), M + cw, sy - fs - 1, { size: fs - 2.5, align: 'right', color: MUTED });
      }
      // Signatures across the bottom (the claimant has their own fields above)
      const signers = s.voucherSigners.filter((x) => x.who !== 'claimant');
      const n = signers.length;
      if (n) {
        const slot = tw / n, ly = Math.max(M + (small ? 10 : 18), Math.min(y - rowH - 3, y - claimantH) - signH - (small ? 4 : 30));
        signers.forEach((sg, i) => {
          const cx = M + slot * i + slot / 2, who = sg.who !== 'none' ? v.signers[sg.who] : undefined;
          const img = s.voucherSignatures && who?.userId ? this.sigs.get(who.userId) : undefined;
          if (img) {
            const sc = Math.min((slot - 40) / img.width, (signH - 30) / img.height, 1);
            page.drawImage(img, { x: cx - (img.width * sc) / 2, y: ly + 14, width: img.width * sc, height: img.height * sc });
          }
          text(page, sg.label, cx, ly, { size: fs + 0.5, align: 'center', maxW: slot - 8 });
          if (who?.name) text(page, `${who.name}${who.date ? ` · ${this.day(who.date)}` : ''}`.replace('·', '-'), cx, ly - fs - 2, { size: fs - 2.5, align: 'center', color: MUTED, maxW: slot - 8 });
        });
      }
      first = false;
    }
  }
}

async function build(vouchers: VoucherData[]) {
  const s = await getSettings();
  const doc = await PDFDocument.create();
  doc.setTitle(vouchers.length === 1 ? `${s.voucherTitle} ${vouchers[0].no}` : s.voucherTitle);
  doc.setAuthor(s.lhCompany || s.companyName); doc.setCreator(s.appName); doc.setProducer(s.appName);
  const fonts = await pdfFonts(doc);
  const logo = await letterheadLogo(doc);
  const sigs = new Map<string, PDFImage>();
  if (s.voucherSignatures) {
    const ids = [...new Set(vouchers.flatMap((v) => Object.values(v.signers).map((x) => x?.userId)).filter(Boolean))];
    for (const r of await q<Row>(`SELECT key, mime, data FROM assets WHERE key = ANY($1)`, [ids.map((x) => `sig:${x}`)])) {
      const img = await embedImage(doc, r.mime, r.data); if (img) sigs.set(r.key.slice(4), img);
    }
  }
  const b = new Builder(doc, s, fonts, logo, sigs);
  for (const v of vouchers) b.add(v);
  return doc.save();
}

/** One claim / advance / cash book line. Same access as opening the claim. */
export async function voucherPdf(user: PublicUser, id: string) {
  const { claim } = await getClaimFull(id, user); // checks access
  return { bytes: await build([await voucherData(id)]), filename: `Voucher-${claim.claimNo.replace(/[^\w.-]+/g, '-')}.pdf` };
}

/** Every payment out of a petty cash fund in a month, one voucher each, in cash book order. */
export async function fundVouchersPdf(user: PublicUser, fundId: string, month: string) {
  const fund = await getFund(fundId);
  if (!canSeeFund(user, fund)) throw new HttpError(403, 'forbidden', 'You cannot open this cash book.');
  const { from, to, label } = monthRange(month);
  const ids = (await q<Row>(`SELECT DISTINCT ON (t.claim_id) t.claim_id, t.txn_date, t.created_at FROM petty_txns t
                               WHERE t.fund_id = $1 AND t.kind = 'payout' AND t.claim_id IS NOT NULL AND t.txn_date BETWEEN $2 AND $3
                               ORDER BY t.claim_id, t.txn_date`, [fundId, from, to]))
    .sort((a, b) => String(a.txn_date).localeCompare(String(b.txn_date)) || +new Date(a.created_at) - +new Date(b.created_at));
  if (!ids.length) throw new HttpError(404, 'none', `No payments in ${label}.`);
  const data = [];
  for (const r of ids) data.push(await voucherData(r.claim_id));
  return { bytes: await build(data), filename: `Vouchers ${label} - ${fund.name}.pdf`.replace(/[^\w .()-]+/g, '') };
}

/** A sample voucher with the current settings (Settings → Letterhead & forms). */
export async function sampleVoucherPdf(user: PublicUser) {
  return build([{
    no: 'CB-202609-014', name: user.name, date: new Date().toISOString(), total: 141500,
    lines: [
      { particular: 'Taxi charges (Office to MPT)', qty: '1', amount: 12000 },
      { particular: 'Coffee mix and sugar for office', qty: '2', amount: 36000 },
      { particular: 'Printer toner', qty: '1', amount: 93500 },
    ],
    signers: { claimant: { userId: user.id, name: user.name, date: new Date().toISOString() }, cashier: { userId: user.id, name: user.name, date: new Date().toISOString() } },
  }]);
}
