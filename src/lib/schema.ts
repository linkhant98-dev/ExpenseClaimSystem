/* Database schema. Runs on every cold start, so every statement is idempotent and changes stay additive. */
export const SCHEMA_SQL = `
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  name text NOT NULL,
  email text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'employee',
  approver_id uuid REFERENCES users(id) ON DELETE SET NULL,
  telegram_chat_id text NOT NULL DEFAULT '',
  notify_email boolean NOT NULL DEFAULT true,
  notify_telegram boolean NOT NULL DEFAULT true,
  password_hash text NOT NULL,
  default_pw boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  failed_count int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  yearly_budget numeric(14,2),
  active boolean NOT NULL DEFAULT true,
  sort int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS petty_funds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  custodian_id uuid REFERENCES users(id) ON DELETE SET NULL,
  float_amount numeric(14,2) NOT NULL DEFAULT 0,
  low_threshold numeric(14,2) NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS claim_seq;
CREATE TABLE IF NOT EXISTS claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_no text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','paid','cancelled')),
  approver_id uuid REFERENCES users(id) ON DELETE SET NULL,
  total numeric(14,2) NOT NULL DEFAULT 0,
  submitted_at timestamptz,
  decided_at timestamptz,
  decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decision_note text NOT NULL DEFAULT '',
  paid_at timestamptz,
  paid_by uuid REFERENCES users(id) ON DELETE SET NULL,
  pay_method text CHECK (pay_method IN ('petty_cash','bank','cash')),
  pay_ref text NOT NULL DEFAULT '',
  fund_id uuid REFERENCES petty_funds(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS claims_user ON claims(user_id);
CREATE INDEX IF NOT EXISTS claims_approver ON claims(approver_id, status);
CREATE INDEX IF NOT EXISTS claims_status ON claims(status);

CREATE TABLE IF NOT EXISTS claim_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  expense_date date NOT NULL,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  description text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  sort int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS claim_items_claim ON claim_items(claim_id);
CREATE INDEX IF NOT EXISTS claim_items_date ON claim_items(expense_date);

CREATE TABLE IF NOT EXISTS attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  filename text NOT NULL,
  mime text NOT NULL,
  size int NOT NULL,
  data bytea NOT NULL,
  uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attachments_claim ON attachments(claim_id);

CREATE TABLE IF NOT EXISTS claim_events (
  id bigserial PRIMARY KEY,
  claim_id uuid NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  user_name text NOT NULL DEFAULT '',
  action text NOT NULL,
  note text NOT NULL DEFAULT '',
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS claim_events_claim ON claim_events(claim_id);

-- Petty cash ledger. amount > 0 = money in (top-up), < 0 = money out (claim payout, spend).
CREATE TABLE IF NOT EXISTS petty_txns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fund_id uuid NOT NULL REFERENCES petty_funds(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('topup','payout','adjust','reversal')),
  amount numeric(14,2) NOT NULL CHECK (amount <> 0),
  claim_id uuid REFERENCES claims(id) ON DELETE SET NULL,
  txn_date date NOT NULL DEFAULT current_date,
  note text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS petty_txns_fund ON petty_txns(fund_id, txn_date);

-- Two-level approval for high-value claims: the first approval is kept here, then admin/finance give the final one.
ALTER TABLE claims ADD COLUMN IF NOT EXISTS level1_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS level1_at timestamptz;

-- Roles are editable sets of permissions (see perms.ts). users.role holds the role key.
CREATE TABLE IF NOT EXISTS roles (
  key text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  permissions text[] NOT NULL DEFAULT '{}',
  system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;

-- Phone push notifications (iOS APNs device tokens, Android FCM tokens).
CREATE TABLE IF NOT EXISTS push_tokens (
  token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('ios','android')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_tokens_user ON push_tokens(user_id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_push boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- Integration keys entered in Settings → Integrations (encrypted, see config.ts).
CREATE TABLE IF NOT EXISTS app_secrets (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Lists an admin manages: departments and payment methods (petty_cash is linked to the funds).
CREATE TABLE IF NOT EXISTS departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  sort int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS payment_methods (
  key text PRIMARY KEY,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'other' CHECK (kind IN ('petty_cash','other')),
  ref_label text NOT NULL DEFAULT 'Reference',
  active boolean NOT NULL DEFAULT true,
  sort int NOT NULL DEFAULT 0
);
ALTER TABLE claims DROP CONSTRAINT IF EXISTS claims_pay_method_check;

-- Claim numbers from Settings → Lists → Claim number format; one counter per period ("2026", "2026-10" or "all").
CREATE TABLE IF NOT EXISTS claim_counters (
  scope text PRIMARY KEY,
  n int NOT NULL DEFAULT 0
);

-- Approval workflow: extra levels by amount. Level 1 is always the claimant's approver.
CREATE TABLE IF NOT EXISTS approval_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  min_amount numeric(14,2) NOT NULL CHECK (min_amount >= 0),
  approver_type text NOT NULL CHECK (approver_type IN ('team','role','user')),
  role_key text,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
-- The levels a claim must pass (snapshot taken when it is submitted) and where it is now.
ALTER TABLE claims ADD COLUMN IF NOT EXISTS stages jsonb NOT NULL DEFAULT '[]';
ALTER TABLE claims ADD COLUMN IF NOT EXISTS stage int NOT NULL DEFAULT 0;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS approver_role text;
CREATE TABLE IF NOT EXISTS claim_approvals (
  id bigserial PRIMARY KEY,
  claim_id uuid NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  stage int NOT NULL,
  label text NOT NULL DEFAULT '',
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  user_name text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS claim_approvals_claim ON claim_approvals(claim_id);

-- Uploaded branding files (logo).
CREATE TABLE IF NOT EXISTS assets (
  key text PRIMARY KEY,
  mime text NOT NULL,
  data bytea NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Demo data (Settings → Demo data) is flagged so it can be reset or removed without touching real records.
ALTER TABLE users ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
ALTER TABLE petty_funds ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
ALTER TABLE approval_rules ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
ALTER TABLE payment_methods ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS demo_budget boolean NOT NULL DEFAULT false;

-- Cash advances are claims of kind 'advance'. An expense claim can settle one advance (advance_id):
-- the company pays the difference, or the employee returns the leftover (pay_amount < 0). A settled advance is 'settled'.
ALTER TABLE claims ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'claim';
ALTER TABLE claims ADD COLUMN IF NOT EXISTS advance_id uuid REFERENCES claims(id) ON DELETE SET NULL;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS pay_amount numeric(14,2);
ALTER TABLE claims ADD COLUMN IF NOT EXISTS needed_by date;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS settled_at timestamptz;
CREATE INDEX IF NOT EXISTS claims_kind ON claims(kind, status);
CREATE INDEX IF NOT EXISTS claims_advance ON claims(advance_id);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'claims_status_check2') THEN
    ALTER TABLE claims DROP CONSTRAINT IF EXISTS claims_status_check;
    ALTER TABLE claims ADD CONSTRAINT claims_status_check2 CHECK (status IN ('draft','submitted','approved','rejected','paid','cancelled','settled'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'claims_kind_check') THEN
    ALTER TABLE claims ADD CONSTRAINT claims_kind_check CHECK (kind IN ('claim','advance'));
  END IF;
  -- 'return' = an employee paying back the unused part of an advance into petty cash.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'petty_txns_kind_check2') THEN
    ALTER TABLE petty_txns DROP CONSTRAINT IF EXISTS petty_txns_kind_check;
    ALTER TABLE petty_txns ADD CONSTRAINT petty_txns_kind_check2 CHECK (kind IN ('topup','payout','adjust','reversal','return'));
  END IF;
END $$;

-- Cash book (Sept 2026 cashbook format): two-level categories, projects, and expenses paid straight from petty cash.
ALTER TABLE categories ADD COLUMN IF NOT EXISTS group_name text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE claim_items ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES projects(id) ON DELETE SET NULL;
-- 'cashbook' = an expense recorded straight in the cash book (no claim/approval); 'claim' = a normal claim.
ALTER TABLE claims ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'claim';

CREATE TABLE IF NOT EXISTS notify_log (
  id bigserial PRIMARY KEY,
  channel text NOT NULL,
  target text NOT NULL,
  subject text NOT NULL,
  ok boolean NOT NULL,
  error text NOT NULL DEFAULT '',
  at timestamptz NOT NULL DEFAULT now()
);

-- Advance Settlement Form: the person's position, and an invoice number and quantity on each expense line.
ALTER TABLE users ADD COLUMN IF NOT EXISTS position text NOT NULL DEFAULT '';
ALTER TABLE claim_items ADD COLUMN IF NOT EXISTS invoice_no text NOT NULL DEFAULT '';
ALTER TABLE claim_items ADD COLUMN IF NOT EXISTS qty numeric(12,2) NOT NULL DEFAULT 1;

-- Project master: code, client, manager, budget, dates and status. Claims and cash advances link to a project
-- (claims.project_id); each expense line carries its project too (claim_items.project_id), defaulting to the claim's.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS code text NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS client text NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS budget numeric(14,2);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS start_date date;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS end_date date;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projects_status_check') THEN
    ALTER TABLE projects ADD CONSTRAINT projects_status_check CHECK (status IN ('active','on_hold','closed'));
  END IF;
END $$;
UPDATE projects SET status = 'closed' WHERE NOT active AND status = 'active';
ALTER TABLE claims ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES projects(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS claims_project ON claims(project_id);
CREATE INDEX IF NOT EXISTS claim_items_project ON claim_items(project_id);

-- Approval rules apply to expense claims, to cash advances (and the claims that settle them), or to both.
ALTER TABLE approval_rules ADD COLUMN IF NOT EXISTS applies_to text NOT NULL DEFAULT 'all';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_rules_applies_check') THEN
    ALTER TABLE approval_rules ADD CONSTRAINT approval_rules_applies_check CHECK (applies_to IN ('all','claim','advance'));
  END IF;
END $$;

-- Admin password resets requested with the ADMIN_RESET_PASSWORD environment variable (a fingerprint per value, so each
-- value is applied once and does not overwrite a password changed afterwards).
CREATE TABLE IF NOT EXISTS admin_resets (fingerprint text PRIMARY KEY, username text NOT NULL, at timestamptz NOT NULL DEFAULT now());
`;
