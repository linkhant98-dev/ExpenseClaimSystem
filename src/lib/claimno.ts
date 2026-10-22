/* Claim-number formats, e.g. EC-{YYYY}-{SEQ5}. Shared by server and the Settings preview. */

/** Fills in a claim-number format for a date and sequence number. */
export function formatClaimNo(fmt: string, d: Date, n: number) {
  const y = String(d.getFullYear()), m = String(d.getMonth() + 1).padStart(2, '0');
  return fmt.replace(/\{YYYY\}/g, y).replace(/\{YY\}/g, y.slice(2)).replace(/\{MM\}/g, m)
    .replace(/\{SEQ([3-8])\}/g, (_, w) => String(n).padStart(Number(w), '0'));
}
/** Numbering restarts per month when the format shows the month, per year when it shows the year, otherwise never. */
export function counterScope(fmt: string, d: Date) {
  const y = String(d.getFullYear()), m = String(d.getMonth() + 1).padStart(2, '0');
  return /\{MM\}/.test(fmt) ? `${y}-${m}` : /\{YY(YY)?\}/.test(fmt) ? y : 'all';
}
