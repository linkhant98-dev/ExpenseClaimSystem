'use client';
/* Builds the "expense record" ZIP in the browser: the Excel summary plus every receipt, so there is no server size limit.
   Folders: receipts/<YYYY-MM>/<claim no> <employee>/<file> when the period covers several months, otherwise receipts/<claim>/. */
import { api, ApiError, saveBlob } from './client';

export interface ReceiptInfo { id: string; filename: string; size: number; claimNo: string; employee: string; month: string }

export const listReceipts = (qs: string) => api<{ attachments: ReceiptInfo[] }>(`reports/attachments?${qs}`).then((r) => r.attachments);

const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, '').trim();

export async function downloadReceiptsZip(qs: string, zipName: string, onProgress: (msg: string, pct: number) => void) {
  const { default: JSZip } = await import('jszip');
  const z = new JSZip();
  onProgress('Building Excel summary…', 2);
  const x = await fetch(`/api/reports/xlsx?${qs}`);
  if (!x.ok) throw new ApiError(x.status, 'xlsx', 'Could not build the Excel file.');
  const xlsxName = /filename="([^"]+)"/.exec(x.headers.get('content-disposition') || '')?.[1] || 'expenses.xlsx';
  z.file(xlsxName, await x.arrayBuffer());
  const list = await listReceipts(qs);
  const byMonth = new Set(list.map((a) => a.month)).size > 1;
  const used = new Set<string>();
  let failed = 0;
  for (const [i, a] of list.entries()) {
    onProgress(`Adding receipt ${i + 1} of ${list.length}…`, 5 + Math.round((i / Math.max(1, list.length)) * 85));
    const r = await fetch(`/api/attachments/${a.id}`);
    if (!r.ok) { failed++; continue; }
    let path = `receipts/${byMonth && a.month ? a.month + '/' : ''}${clean(`${a.claimNo} ${a.employee}`)}/${clean(a.filename) || 'receipt'}`;
    for (let n = 2; used.has(path); n++) path = path.replace(/( \(\d+\))?(\.\w+)?$/, ` (${n})$2`);
    used.add(path);
    z.file(path, await r.arrayBuffer());
  }
  onProgress('Compressing…', 92);
  const blob = await z.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } },
    (m) => onProgress('Compressing…', 92 + Math.round(m.percent * 0.07)));
  await saveBlob(blob, zipName);
  onProgress('Done', 100);
  return { receipts: list.length - failed, failed };
}

/* ---------- time periods ---------- */
const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export type PeriodKey = 'this_month' | 'last_month' | 'this_quarter' | 'last_quarter' | 'this_year' | 'last_year' | 'custom';
export const PERIODS: [PeriodKey, string][] = [
  ['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'], ['last_quarter', 'Last quarter'],
  ['this_year', 'This year'], ['last_year', 'Last year'], ['custom', 'Custom dates'],
];
export function periodRange(k: Exclude<PeriodKey, 'custom'>, now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth(), q = Math.floor(m / 3) * 3;
  switch (k) {
    case 'this_month': return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
    case 'last_month': return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    case 'this_quarter': return { from: iso(new Date(y, q, 1)), to: iso(new Date(y, q + 3, 0)) };
    case 'last_quarter': return { from: iso(new Date(y, q - 3, 1)), to: iso(new Date(y, q, 0)) };
    case 'this_year': return { from: `${y}-01-01`, to: `${y}-12-31` };
    case 'last_year': return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  }
}
