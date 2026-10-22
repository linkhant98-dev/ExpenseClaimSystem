import type { Perm } from './perms';

/** A role key from the roles table (admin, finance, approver, employee, or a custom one). */
export type Role = string;
export type ClaimStatus = 'draft' | 'submitted' | 'approved' | 'rejected' | 'paid' | 'cancelled';
/** A payment method key from Settings → Lists (petty_cash, bank, cash, or one an admin added). */
export type PayMethod = string;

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
  /** Old single second-level threshold; moved into approval_rules on first start. */
  highValueThreshold: number;
  maxAttachmentMb: number;
  /** Shown on the privacy, support and account-deletion pages. */
  supportEmail: string;
  /** Branding */
  appName: string;
  primaryColor: string;
  /** 0 = the built-in Sunfix logo, otherwise the time an admin uploaded a logo (used to refresh caches). */
  logoVersion: number;
  /** e.g. EC-{YYYY}-{SEQ5}. Tokens: {YYYY} {YY} {MM} {SEQ3}…{SEQ8}. Numbering restarts each month if {MM} is used, each year if {YYYY}/{YY} is. */
  claimNoFormat: string;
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
  /** Approval levels fixed at submission, the current one (0-based), and who it waits for. */
  stages: { kind: 'user' | 'role' | 'team'; userId?: string; roleKey?: string; label: string }[]; stage: number;
  approverRole: string | null; approverRoleName: string; approvedBy: string[]; payMethodName: string;
  approvals?: { stage: number; label: string; userName: string; note: string; at: string }[];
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
