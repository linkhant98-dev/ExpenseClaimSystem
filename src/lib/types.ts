import type { Perm } from './perms';

/** A role key from the roles table (admin, finance, approver, employee, or a custom one). */
export type Role = string;
export type ClaimStatus = 'draft' | 'submitted' | 'approved' | 'rejected' | 'paid' | 'cancelled';
export type PayMethod = 'petty_cash' | 'bank' | 'cash';

export interface PublicUser {
  id: string; username: string; name: string; email: string; department: string; role: Role; roleName: string; permissions: Perm[];
  approverId: string | null; approverName: string; telegramChatId: string; notifyEmail: boolean; notifyTelegram: boolean; notifyPush: boolean;
  defaultPw: boolean; active: boolean; lastLoginAt: string | null;
}

export interface Settings {
  companyName: string;
  currency: string;
  timezone: string;
  telegramGroupChatId: string;
  financeEmails: string;
  /** Claims at or above this total need a second, final approval by admin/finance. 0 = off. */
  highValueThreshold: number;
  maxAttachmentMb: number;
  /** Shown on the privacy, support and account-deletion pages. */
  supportEmail: string;
}

export interface ClaimItem { id?: string; expenseDate: string; categoryId: string | null; categoryName?: string; description: string; amount: number }
export interface Attachment { id: string; filename: string; mime: string; size: number; createdAt: string }
export interface ClaimEvent { id: number; userName: string; action: string; note: string; at: string }

export interface Claim {
  id: string; claimNo: string; userId: string; userName: string; department: string; title: string; notes: string;
  status: ClaimStatus; approverId: string | null; approverName: string; total: number;
  submittedAt: string | null; decidedAt: string | null; decidedByName: string; decisionNote: string;
  paidAt: string | null; paidByName: string; payMethod: PayMethod | null; payRef: string; fundId: string | null; fundName: string;
  level1ByName: string; level1At: string | null; decidedById: string | null; level1ById: string | null;
  createdAt: string; updatedAt: string; itemCount?: number; attachmentCount?: number;
  items?: ClaimItem[]; attachments?: Attachment[]; events?: ClaimEvent[];
}

export interface Fund {
  id: string; name: string; custodianId: string | null; custodianName: string; floatAmount: number; lowThreshold: number;
  active: boolean; balance: number; paidOutMonth: number;
}
export interface PettyTxn {
  id: string; fundId: string; kind: 'topup' | 'payout' | 'adjust' | 'reversal'; amount: number; claimId: string | null; claimNo: string;
  txnDate: string; note: string; createdByName: string; createdAt: string; balance?: number;
}
