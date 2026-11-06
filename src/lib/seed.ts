/* Starting data for a new database. No imports with runtime code, so `npm run db:export` can turn it into db/seed.sql.
   The app (bootstrap.ts) and db/seed.sql both use these values. */
import type { Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  companyName: 'Sunfix',
  currency: 'MMK',
  timezone: 'Asia/Yangon',
  telegramGroupChatId: '',
  financeEmails: '',
  highValueThreshold: 0,
  maxAttachmentMb: 4,
  supportEmail: '',
  appName: 'Expense Claims',
  primaryColor: '#008b47',
  logoVersion: 0,
  // Numbered per month, e.g. EC-2026-11-001 / CA-2026-11-001.
  claimNoFormat: 'EC-{YYYY}-{MM}-{SEQ3}',
  advanceNoFormat: 'CA-{YYYY}-{MM}-{SEQ3}',
  permsVersion: 1,
  catsVersion: 1,
  flowVersion: 1,
  selfApproveWhenAlone: true,
  adminApproveOwn: true,
  lhCompany: 'SUNFIX CONSULTING MYANMAR Co., Ltd.',
  lhAddress: 'Dagon Center 2, Unit (B), 8(B), Pyay Road, Sanchaung\nTownship, Yangon, Myanmar.',
  lhPhone: '09-773103701',
  lhEmail: 'info.sunfix@sunfixconsulting.com.mm',
  lhColor: '#00b140',
  lhLogoVersion: 0,
  voucherTitle: 'DEBIT VOUCHER',
  // The claimant's name and signature have their own fields on the voucher (see voucher.ts).
  voucherSigners: [{ label: 'Cashier', who: 'cashier' }, { label: 'Chief Accountant', who: 'approver' }, { label: 'Manager', who: 'final' }],
  voucherSignatures: true,
  voucherQty: true,
  voucherPaper: 'A5',
  settleTitle: 'Advance Settlement Form',
  // Cash advance route: Manager (level 1) → Director (level 2) → Chief Accountant (level 3), then the Cashier pays.
  settleSigners: [{ label: 'Cashier', who: 'cashier' }, { label: 'Advance Settle Person', who: 'claimant' }, { label: 'Manager', who: 'level1' },
    { label: 'Executive Director', who: 'level2' }, { label: 'Chief Accountant', who: 'level3' }],
  settlePaper: 'Letter',
};

/** Categories as in the "Categories of expense" sheet of the cash book: [group, category]. */
export const DEFAULT_CATEGORIES: [string, string][] = [
  ['Office Accessories', 'Office Supply'], ['Office Accessories', 'Office Furniture'], ['Office Accessories', 'Kitchen Supply'],
  ['Computer Expense', 'New Computer'], ['Computer Expense', 'Computer Repair'],
  ['Tower & Electric Bill', 'Tower & Electric Bill'], ['Electric (EPC)', 'Electric (EPC)'],
  ['Transportation', 'Transportation'], ['Trip', 'Trip'], ['Entertainment', 'Entertainment'],
  ['Project', 'Project Expense'], ['Others', 'Others'],
];
/** Categories used before the cash-book format, and the group each one belongs to now. */
export const OLD_CATEGORY_GROUPS: Record<string, string> = {
  Travel: 'Trip', Accommodation: 'Trip', 'Transport / Taxi': 'Transportation', Fuel: 'Transportation', Meals: 'Entertainment',
  'Client Entertainment': 'Entertainment', 'Office Supplies': 'Office Accessories', 'Phone & Internet': 'Office Accessories',
  'Repairs & Maintenance': 'Office Accessories', Training: 'Others',
};

export const DEFAULT_PAY_METHODS = [
  { key: 'petty_cash', name: 'Petty cash', kind: 'petty_cash' as const, refLabel: 'Voucher no', active: true },
  { key: 'bank', name: 'Bank transfer', kind: 'other' as const, refLabel: 'Transfer ID', active: true },
  { key: 'cash', name: 'Cash / other', kind: 'other' as const, refLabel: 'Reference', active: true },
];
