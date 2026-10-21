/* Petty cash funds and their ledger. Claims paid by petty cash write a payout line here (see claims.payClaim). */
import { after } from 'next/server';
import { one, q, tx, type Db } from './db';
import { HttpError, can } from './http';
import { appUrl, notify } from './notify';
import { getSettings, todayIn } from './settings';
import type { Fund, PettyTxn, PublicUser } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export async function fundBalance(fundId: string, db?: Db) {
  const r = await one<{ b: number }>('SELECT COALESCE(sum(amount), 0)::numeric AS b FROM petty_txns WHERE fund_id = $1', [fundId], db);
  return r?.b ?? 0;
}

/** See a fund's ledger: all-funds viewers, fund managers, or its custodian. */
export const canSeeFund = (u: PublicUser, f: { custodianId: string | null }) => can(u, 'petty.view') || can(u, 'petty.manage') || f.custodianId === u.id;
/** Top up / adjust: fund managers or the custodian. */
export const canUseFund = (u: PublicUser, f: { custodianId: string | null }) => can(u, 'petty.manage') || f.custodianId === u.id;

const FUND_SELECT = `
  SELECT f.*, u.name AS custodian_name,
         COALESCE((SELECT sum(amount) FROM petty_txns t WHERE t.fund_id = f.id), 0)::numeric AS balance,
         COALESCE((SELECT -sum(amount) FROM petty_txns t WHERE t.fund_id = f.id AND t.kind IN ('payout','reversal')
                    AND date_trunc('month', t.txn_date) = date_trunc('month', (now() AT TIME ZONE COALESCE((SELECT data->>'timezone' FROM settings WHERE id = 1), 'UTC'))::date)), 0)::numeric AS paid_out_month
    FROM petty_funds f LEFT JOIN users u ON u.id = f.custodian_id`;

const rowToFund = (r: Row): Fund => ({
  id: r.id, name: r.name, custodianId: r.custodian_id, custodianName: r.custodian_name || '', floatAmount: r.float_amount,
  lowThreshold: r.low_threshold, active: r.active, balance: r.balance, paidOutMonth: r.paid_out_month,
});

export async function listFunds(user: PublicUser, activeOnly = false) {
  const rows = await q<Row>(`${FUND_SELECT} ${activeOnly ? 'WHERE f.active' : ''} ORDER BY f.active DESC, f.name`);
  const funds = rows.map(rowToFund);
  // Paying a claim from petty cash needs the fund list too.
  return can(user, 'petty.view') || can(user, 'petty.manage') || can(user, 'claim.pay') ? funds : funds.filter((f) => f.custodianId === user.id);
}

export async function getFund(id: string, db?: Db) {
  const r = await one<Row>(`${FUND_SELECT} WHERE f.id = $1`, [id], db);
  if (!r) throw new HttpError(404, 'not_found', 'Fund not found.');
  return rowToFund(r);
}

export interface FundIn { name: string; custodianId: string | null; floatAmount: number; lowThreshold: number; active: boolean; openingBalance?: number }
export async function saveFund(user: PublicUser, b: FundIn, id?: string) {
  return tx(async (db) => {
    if (id) {
      const r = await one<Row>('UPDATE petty_funds SET name=$2, custodian_id=$3, float_amount=$4, low_threshold=$5, active=$6 WHERE id=$1 RETURNING id',
        [id, b.name.trim(), b.custodianId, b.floatAmount, b.lowThreshold, b.active], db);
      if (!r) throw new HttpError(404, 'not_found', 'Fund not found.');
      return getFund(id, db);
    }
    const r = await one<Row>('INSERT INTO petty_funds (name, custodian_id, float_amount, low_threshold, active) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [b.name.trim(), b.custodianId, b.floatAmount, b.lowThreshold, b.active], db);
    if (b.openingBalance && b.openingBalance > 0) {
      await q(`INSERT INTO petty_txns (fund_id, kind, amount, txn_date, note, created_by, created_by_name) VALUES ($1,'topup',$2,$3,'Opening balance',$4,$5)`,
        [r!.id, b.openingBalance, todayIn((await getSettings(db)).timezone), user.id, user.name], db);
    }
    return getFund(r!.id, db);
  });
}

export async function ledger(fundId: string, from?: string, to?: string): Promise<{ opening: number; txns: PettyTxn[] }> {
  const p: unknown[] = [fundId];
  const opening = from ? (await one<{ b: number }>('SELECT COALESCE(sum(amount),0)::numeric AS b FROM petty_txns WHERE fund_id = $1 AND txn_date < $2', [fundId, from]))!.b : 0;
  let where = 'WHERE t.fund_id = $1';
  if (from) { p.push(from); where += ` AND t.txn_date >= $${p.length}`; }
  if (to) { p.push(to); where += ` AND t.txn_date <= $${p.length}`; }
  const rows = await q<Row>(`SELECT t.*, c.claim_no FROM petty_txns t LEFT JOIN claims c ON c.id = t.claim_id ${where} ORDER BY t.txn_date, t.created_at`, p);
  let bal = opening;
  const txns = rows.map((r) => {
    bal = Math.round((bal + r.amount) * 100) / 100;
    return { id: r.id, fundId: r.fund_id, kind: r.kind, amount: r.amount, claimId: r.claim_id, claimNo: r.claim_no || '', txnDate: r.txn_date, note: r.note,
      createdByName: r.created_by_name, createdAt: new Date(r.created_at).toISOString(), balance: bal } as PettyTxn;
  });
  return { opening, txns };
}

export interface TxnIn { kind: 'topup' | 'adjust'; amount: number; date: string; note: string }
/** Top-up (money in) or a count adjustment (+/-). Payouts only come from paying claims. */
export async function addTxn(user: PublicUser, fundId: string, b: TxnIn) {
  const res = await tx(async (db) => {
    const f = await one<Row>('SELECT * FROM petty_funds WHERE id = $1 FOR UPDATE', [fundId], db);
    if (!f) throw new HttpError(404, 'not_found', 'Fund not found.');
    if (!canUseFund(user, { custodianId: f.custodian_id })) throw new HttpError(403, 'forbidden', 'Only finance, admin or the fund custodian can do this.');
    if (b.kind === 'topup' && b.amount <= 0) throw new HttpError(400, 'bad_amount', 'A top-up must be more than 0.');
    if (b.kind === 'adjust' && !b.note.trim()) throw new HttpError(400, 'note_required', 'Say why the balance is adjusted.');
    const bal = await fundBalance(fundId, db);
    if (bal + b.amount < 0) throw new HttpError(409, 'negative', 'The balance cannot go below 0.');
    await q('INSERT INTO petty_txns (fund_id, kind, amount, txn_date, note, created_by, created_by_name) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [fundId, b.kind, b.amount, b.date, b.note.trim(), user.id, user.name], db);
    return bal + b.amount;
  });
  if (b.amount < 0) after(() => lowBalanceAlert(fundId, res));
  return getFund(fundId);
}

/** Telegram/email to the custodian and finance when a fund drops to or below its low-balance level. */
export async function lowBalanceAlert(fundId: string, balance: number) {
  const f = await getFund(fundId);
  if (!(f.lowThreshold > 0 && balance <= f.lowThreshold)) return;
  const s = await getSettings();
  const ids = [f.custodianId, ...(await q<Row>(`SELECT u.id FROM users u LEFT JOIN roles r ON r.key = u.role
                                                 WHERE u.active AND (u.role = 'admin' OR 'petty.manage' = ANY(r.permissions))`)).map((r) => r.id)].filter(Boolean);
  const people = await q<Row>('SELECT name, email, telegram_chat_id, notify_email, notify_telegram FROM users WHERE id = ANY($1)', [ids]);
  const fmt = (n: number) => `${s.currency} ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  await notify(people.map((r) => ({ name: r.name, email: r.email, telegramChatId: r.telegram_chat_id, notifyEmail: r.notify_email, notifyTelegram: r.notify_telegram })), {
    title: `Petty cash low: ${f.name}`,
    lines: [['Balance', fmt(balance)], ['Low level', fmt(f.lowThreshold)], ['Float', fmt(f.floatAmount)], ['Top up needed', fmt(Math.max(0, f.floatAmount - balance))]],
    link: `${appUrl()}/petty-cash/${f.id}`, linkLabel: 'Open fund',
  }, { group: true, finance: true });
}
