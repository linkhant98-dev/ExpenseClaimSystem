import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD');
const id = z.string().uuid();

export const ClaimSchema = z.object({
  title: z.string().trim().min(1, 'required').max(200),
  notes: z.string().max(2000).default(''),
  approverId: id.nullable().default(null),
  items: z.array(z.object({
    expenseDate: date,
    invoiceNo: z.string().trim().max(60).default(''),
    categoryId: id.nullable().default(null),
    projectId: id.nullable().default(null),
    description: z.string().trim().min(1, 'required').max(500),
    qty: z.number().positive('must be more than 0').max(1e6).default(1),
    amount: z.number().positive('must be more than 0').max(1e11),
  })).max(100).default([]),
  advanceId: id.nullable().default(null),
  projectId: id.nullable().default(null),
});

export const AdvanceSchema = z.object({
  title: z.string().trim().min(1, 'required').max(200),
  notes: z.string().max(2000).default(''),
  approverId: id.nullable().default(null),
  projectId: id.nullable().default(null),
  /** What the money is for, line by line; the advance is their total. */
  items: z.array(z.object({
    description: z.string().trim().min(1, 'required').max(500),
    qty: z.number().positive('must be more than 0').max(1e6).default(1),
    amount: z.number().positive('must be more than 0').max(1e11),
  })).max(50).default([]),
  /** Older single-amount requests (no items). */
  amount: z.number().positive('must be more than 0').max(1e11).optional(),
  neededBy: date.nullable().default(null),
}).refine((b) => b.items.length > 0 || b.amount !== undefined, { message: 'Add at least one item with an amount.', path: ['items'] });

export const ActionSchema = z.object({
  action: z.enum(['submit', 'approve', 'reject', 'pay', 'unpay', 'withdraw', 'cancel']),
  note: z.string().max(1000).default(''),
  pay: z.object({
    method: z.string().trim().min(1).max(40),
    fundId: id.nullable().default(null),
    ref: z.string().max(200).default(''),
    date,
  }).optional(),
});

export const FundSchema = z.object({
  name: z.string().trim().min(1).max(100),
  custodianId: id.nullable().default(null),
  floatAmount: z.number().min(0).max(1e11),
  lowThreshold: z.number().min(0).max(1e11),
  active: z.boolean().default(true),
  openingBalance: z.number().min(0).max(1e11).optional(),
});

export const TxnSchema = z.object({
  kind: z.enum(['topup', 'adjust']),
  amount: z.number().refine((n) => n !== 0, 'cannot be 0').refine((n) => Math.abs(n) <= 1e11, 'too large'),
  date,
  note: z.string().max(500).default(''),
});

export const CashExpenseSchema = z.object({
  date,
  description: z.string().trim().min(1, 'required').max(500),
  categoryId: id.nullable().default(null),
  projectId: id.nullable().default(null),
  amount: z.number().positive('must be more than 0').max(1e11),
});

export const ProjectSchema = z.object({
  code: z.string().trim().max(20).regex(/^[A-Za-z0-9._/-]*$/, 'letters, numbers, - _ / . only').default(''),
  name: z.string().trim().min(1, 'required').max(100),
  client: z.string().trim().max(150).default(''),
  managerId: id.nullable().default(null),
  budget: z.number().min(0).max(1e13).nullable().default(null),
  startDate: date.nullable().default(null),
  endDate: date.nullable().default(null),
  status: z.enum(['active', 'on_hold', 'closed']).default('active'),
  description: z.string().trim().max(2000).default(''),
});

export const UserSchema = z.object({
  username: z.string().trim().min(2).max(50).regex(/^[a-zA-Z0-9._-]+$/, 'letters, numbers, . _ - only'),
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().max(200).default(''),
  department: z.string().max(100).default(''),
  position: z.string().trim().max(100).default(''),
  role: z.string().trim().min(1).max(60),
  approverId: id.nullable().default(null),
  telegramChatId: z.string().max(50).default(''),
  active: z.boolean().default(true),
  password: z.string().max(200).optional(),
});

export const ProfileSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().max(200).default(''),
  telegramChatId: z.string().max(50).default(''),
  notifyEmail: z.boolean(),
  notifyTelegram: z.boolean(),
  notifyPush: z.boolean().default(true),
  approverId: id.nullable().default(null),
});

export const CategorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  group: z.string().trim().max(100).default(''),
  yearlyBudget: z.number().min(0).nullable().default(null),
  active: z.boolean().default(true),
});

const signer = z.object({ label: z.string().trim().min(1).max(40), who: z.enum(['none', 'claimant', 'approver', 'final', 'cashier', 'level1', 'level2', 'level3']) });

export const SettingsSchema = z.object({
  companyName: z.string().trim().min(1).max(100),
  currency: z.string().trim().min(1).max(10),
  timezone: z.string().trim().min(1).max(60),
  telegramGroupChatId: z.string().max(50).default(''),
  financeEmails: z.string().max(500).default(''),
  highValueThreshold: z.number().min(0).max(1e11),
  maxAttachmentMb: z.number().min(1).max(4),
  supportEmail: z.string().trim().max(200).default(''),
  appName: z.string().trim().min(1).max(40),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'use a colour like #008b47'),
  advanceNoFormat: z.string().trim().min(3).max(40).refine((f) => /\{SEQ[3-8]\}/.test(f), 'must contain a sequence like {SEQ5}')
    .refine((f) => /^[A-Za-z0-9{}\-_/.]+$/.test(f), 'letters, numbers, - _ / . and {tokens} only'),
  claimNoFormat: z.string().trim().min(3).max(40).refine((f) => /\{SEQ[3-8]\}/.test(f), 'must contain a sequence like {SEQ5}')
    .refine((f) => /^[A-Za-z0-9{}\-_/.]+$/.test(f), 'letters, numbers, - _ / . and {tokens} only'),
  lhCompany: z.string().trim().max(120),
  lhAddress: z.string().trim().max(400),
  lhPhone: z.string().trim().max(100),
  lhEmail: z.string().trim().max(150),
  lhColor: z.string().regex(/^(#[0-9a-fA-F]{6})?$/, 'use a colour like #00b140'),
  voucherTitle: z.string().trim().min(1).max(60),
  voucherSigners: z.array(signer).max(5),
  settleTitle: z.string().trim().min(1).max(60),
  settleSigners: z.array(signer).max(6),
  settlePaper: z.enum(['Letter', 'A4']),
  selfApproveWhenAlone: z.boolean(),
  adminApproveOwn: z.boolean(),
  voucherSignatures: z.boolean(),
  voucherQty: z.boolean(),
  voucherPaper: z.enum(['A5', 'A4']),
}).partial();
