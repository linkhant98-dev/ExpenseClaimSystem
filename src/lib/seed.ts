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
  claimNoFormat: 'EC-{YYYY}-{SEQ5}',
  advanceNoFormat: 'CA-{YYYY}-{SEQ5}',
  permsVersion: 1,
};

export const DEFAULT_CATEGORIES = ['Travel', 'Transport / Taxi', 'Fuel', 'Meals', 'Accommodation', 'Office Supplies', 'Phone & Internet',
  'Client Entertainment', 'Repairs & Maintenance', 'Training', 'Others'];

export const DEFAULT_PAY_METHODS = [
  { key: 'petty_cash', name: 'Petty cash', kind: 'petty_cash' as const, refLabel: 'Voucher no', active: true },
  { key: 'bank', name: 'Bank transfer', kind: 'other' as const, refLabel: 'Transfer ID', active: true },
  { key: 'cash', name: 'Cash / other', kind: 'other' as const, refLabel: 'Reference', active: true },
];
