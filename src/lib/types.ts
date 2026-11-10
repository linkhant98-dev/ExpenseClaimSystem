import type { Perm } from './perms';

/** A role key from the roles table (admin, finance, approver, employee, or a custom one). */
export type Role = string;
/** 'paid' on an advance means disbursed; 'settled' = an advance closed by its expense claim. */
export type ClaimStatus = 'draft' | 'submitted' | 'approved' | 'rejected' | 'paid' | 'cancelled' | 'settled';
export type ClaimKind = 'claim' | 'advance';
/** A payment method key from Settings → Lists (petty_cash, bank, cash, or one an admin added). */
export type PayMethod = string;

export interface PublicUser {
  id: string; username: string; name: string; email: string; department: string; position: string; role: Role; roleName: string; permissions: Perm[];
  approverId: string | null; approverName: string; telegramChatId: string; notifyEmail: boolean; notifyTelegram: boolean; notifyPush: boolean;
  defaultPw: boolean; active: boolean; lastLoginAt: string | null; hasSignature: boolean;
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
  /** Numbering for cash advances, same tokens. */
  advanceNoFormat: string;
  /** Internal: which built-in permission updates have been applied to existing roles. */
  permsVersion: number;
  /** Internal: 2 = categories use the cash-book groups. */
  catsVersion: number;
  /** Internal: 2 = cash advances have their own approval route, monthly numbering, claimant on the voucher. */
  flowVersion: number;
  /** When nobody but the requester can approve a level, let the requester approve it (logged in the history). */
  selfApproveWhenAlone: boolean;
  /** People with "Approve any claim" (admins) may approve their own requests, even when others could (logged in the history). */
  adminApproveOwn: boolean;
  /** Letterhead on printed forms (vouchers, claim forms). */
  lhCompany: string;
  lhAddress: string;
  lhPhone: string;
  lhEmail: string;
  /** Banner colour; '' = the main colour. */
  lhColor: string;
  /** 0 = use the app logo, otherwise the time a letterhead logo was uploaded. */
  lhLogoVersion: number;
  /** The printed voucher. */
  voucherTitle: string;
  voucherSigners: VoucherSigner[];
  voucherSignatures: boolean;
  voucherQty: boolean;
  voucherPaper: 'A5' | 'A4';
  /** The printed Advance Settlement Form. */
  settleTitle: string;
  settleSigners: VoucherSigner[];
  settlePaper: 'Letter' | 'A4';
}

export type ProjectStatus = 'active' | 'on_hold' | 'closed';
export interface Project {
  id: string; code: string; name: string; client: string; managerId: string | null; managerName: string;
  budget: number | null; startDate: string | null; endDate: string | null; status: ProjectStatus; description: string;
  /** Open for new claims and advances (not closed). */
  active: boolean;
  /** Approved and paid expense lines, all time. */
  spent: number; pending: number; advancesOut: number; used: number;
}

/** A signature place on the voucher and whose signature image goes there. */
export type SignerWho = 'none' | 'claimant' | 'approver' | 'final' | 'cashier' | 'level1' | 'level2' | 'level3';
export interface VoucherSigner { label: string; who: SignerWho }

export interface ClaimItem { id?: string; expenseDate: string; invoiceNo?: string; categoryId: string | null; categoryName?: string; projectId?: string | null; projectName?: string; description: string; qty?: number; amount: number }
export interface Attachment { id: string; filename: string; mime: string; size: number; createdAt: string }
export interface ClaimEvent { id: number; userName: string; action: string; note: string; at: string }

export interface Claim {
  id: string; claimNo: string; userId: string; userName: string; department: string; userPosition: string; title: string; notes: string;
  /** The project the claim or advance is for (lines may carry their own). */
  projectId: string | null; projectName: string; projectCode: string;
  kind: ClaimKind; source: 'claim' | 'cashbook'; advanceId: string | null; advanceNo: string; advanceTotal: number | null; payAmount: number | null; neededBy: string | null; settledAt: string | null;
  status: ClaimStatus; approverId: string | null; approverName: string; total: number;
  submittedAt: string | null; decidedAt: string | null; decidedByName: string; decisionNote: string;
  paidAt: string | null; paidByName: string; payMethod: PayMethod | null; payRef: string; fundId: string | null; fundName: string;
  level1ByName: string; level1At: string | null; decidedById: string | null; level1ById: string | null;
  /** Approval levels fixed at submission, the current one (0-based), and who it waits for. */
  /** Names of the people who can act on the current level (filled when one claim is opened). */
  waitingNames?: string[];
  stages: { kind: 'user' | 'role' | 'team'; userId?: string; roleKey?: string; label: string; selfOk?: boolean }[]; stage: number;
  approverRole: string | null; approverRoleName: string; approvedBy: string[]; payMethodName: string;
  approvals?: { stage: number; label: string; userName: string; note: string; at: string }[];
  settlement?: { id: string; claimNo: string; status: ClaimStatus; total: number; payAmount: number | null };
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
