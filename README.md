# Expense Claims

Expense claims and approvals with petty cash, Telegram and email alerts, a dashboard, and reports. It runs as a web app on Vercel, and as iOS and Android apps built with Capacitor.

**Stack:** Next.js 16 (React 19), PostgreSQL (Neon), Vercel. Capacitor 7 for the mobile apps.

## Features

| Area | What it does |
|---|---|
| **Claims** | Each claim has a title, notes and an approver, plus any number of expense items (date, category, description, amount). You can save a claim as a draft, submit it, withdraw it, cancel it, or edit and resubmit it after a rejection. |
| **Receipts** | Take a photo with the camera, or choose screenshots, photos or PDFs. Large photos are shrunk on the phone before upload. |
| **Approval flow** | Submit → approver approves or rejects (a reason is required to reject) → finance pays. You cannot approve your own claim. **Two-level approval** is optional: claims at or above a set amount also need final approval from finance or admin. |
| **Cash advances** | Request money up front, approved through the same workflow, then disbursed (petty cash, bank…). Settle it later with an expense claim: the company pays the difference, or the employee returns the unused part (back into petty cash). Advances are not counted as spending, so totals never double-count. |
| **Signatures & claim form** | Each person uploads or draws a signature in **Profile**. Every claim and advance has a **Claim form (PDF)** download: logo, details, items, advance settlement, payment, and signed boxes for the claimant, each approval level and the payer. |
| **Petty cash** | Several funds, each with a custodian, a float and a low-balance alert level. Top-ups and count adjustments. Paying a claim *from petty cash* writes a ledger line linked to the claim, and payment is blocked if the fund is short. "Undo payment" adds a reversal line. The ledger shows a running balance and exports to Excel. |
| **Alerts** | Telegram and email on submit (to the approver), first approval, approve or reject (to the claimant), ready to pay (to finance), paid, and petty cash low. There is an optional company Telegram group, and finance emails get a copy. Each person turns their own channels on or off. |
| **Dashboard** | Date range filter (this month, last month, quarter, year, custom). Spending in the period, pending claims, claims for you to approve, claims waiting for payment, monthly chart, totals by category against budget, petty cash balances, and **total per year** across all years. |
| **Reports** | Filter by year, month, status, employee and category. Breakdowns by month, category (with yearly budgets), employee and department. **Excel** export has sheets for Items, Claims, By category, By employee and Petty cash. **Monthly record (.zip)** holds the month's Excel file plus every receipt, in folders by claim. |
| **Roles & permissions** | Roles are sets of 13 permissions that you can edit under **Settings → Roles & permissions**. There are 4 built-in roles (Admin, Finance, Approver, Employee), and you can create your own, e.g. *Cashier* = pay claims + see petty cash. Changes apply right away. Admin always keeps every permission, and a role that people still have cannot be deleted. |
| **Login** | Sign-in page with show/hide password, a Caps Lock warning, "keep me signed in", a lock for one minute after 5 wrong passwords, and a "forgot password" hint (an admin resets it). |

Spending is counted by each item's **expense date**. "Spent" means approved plus paid.

## Run locally

```bash
cp .env.example .env.local   # set DATABASE_URL to any PostgreSQL database
npm install
npm run dev                  # http://localhost:3000
```

The tables are created on the first request. You can also create them up front with `npm run db:setup`, or by running `db/schema.sql` and `db/seed.sql` (see [db/README.md](db/README.md)). Sign in with **admin / admin** and the app will ask you to change the password.

**Demo data (optional):** sign in as admin and open **Settings → Demo data → Load demo data**. This adds a year of sample data: 14 people, Director and Cashier roles, a 3-level approval workflow, petty cash, and about 190 claims with receipts. Reset or remove it there at any time; it never touches real records. Locally, `node scripts/seed-demo.mjs http://localhost:3000` does the same.

## Deploy to Vercel

1. Push this folder to a GitHub repository.
2. In Vercel, choose **Add New → Project** and import the repository. The framework (Next.js) is detected automatically.
3. Under **Storage → Create Database → Neon (Postgres)**, connect it to the project. This sets `DATABASE_URL`.
4. Under **Settings → Environment Variables**, add `APP_SECRET`: a long random string (`openssl rand -hex 32`) that encrypts the integration keys. Keep it the same forever. Then redeploy.
5. Sign in as **admin / admin**, change the password, and set everything else **in the app**:
   * **Settings → Branding**: app name, main colour, logo
   * **Settings → Integrations**: app address, Telegram bot token, email (Resend or SMTP), iPhone/Android push keys. These are stored encrypted, with no redeploy needed.
   * **Settings → Approval workflow**: extra approval levels by amount (approval team, a role or one person)
   * **Settings → Lists**: departments, payment methods, claim-number format
   * **Settings → People / Roles & permissions / Categories**

Every integration value can also be set as a Vercel environment variable of the same name (`TELEGRAM_BOT_TOKEN`, `RESEND_API_KEY`, `SMTP_HOST`, `APNS_KEY`, `FCM_SERVICE_ACCOUNT`, …). A value saved in Settings wins over the variable. See `.env.example`.

Region is set to `sin1` (Singapore) in `vercel.json`.

### Connect Telegram

* **Each person:** go to **Profile → Connect Telegram**, press **Start** in the bot chat, then press **"I pressed Start — check"**. The chat ID is saved and a confirmation message arrives in Telegram.
* **Company group (optional):** add the bot to the group and send any message there. Then go to **Settings → Telegram → Find chats → Use**, and save.
* **Settings → Alert log** shows every message sent, and any errors.

## Mobile apps (iOS and Android)

The native apps are a Capacitor shell that loads this live web app, so **every deploy of `main` updates the apps as well**. Their code lives on separate branches:

| Branch | Contains |
|---|---|
| `main` | The web app (this branch). Vercel deploys it. |
| `mobile` | `main` plus the shared Capacitor setup: `capacitor.config.ts`, offline page, icon tools, build scripts, `MOBILE.md` |
| `mobile-IOS` | `mobile` plus the Xcode project (`ios/`). Open it on a Mac with Xcode. |
| `mobile-Andriod` | `mobile` plus the Android Studio project (`android/`) |

```bash
git checkout mobile-IOS      # or mobile-Andriod
npm install
```

Then follow `MOBILE.md` on that branch. To bring web changes into the mobile branches, merge `main` into `mobile`, then merge `mobile` into each platform branch.

The app is also a **PWA**. On a phone, opening the site and choosing *Add to Home Screen* installs it without the app stores.

## Can't sign in as admin?

`admin` / `admin` only works until the admin changes it (or if `ADMIN_PASSWORD` was set when the site was first set up).
To reset it on Vercel:

1. Vercel → the project → **Settings → Environment Variables** → add `ADMIN_RESET_PASSWORD` with a new password (6+ characters) for **Production**.
2. **Deployments** → the latest one → **⋯ → Redeploy**.
3. Sign in as `admin` with that password, then change it (you are asked to).
4. Delete `ADMIN_RESET_PASSWORD` in Vercel. Each value only works once, so leaving it does not reset the password again, but it is cleaner gone.

The reset also unlocks the account, re-activates it if it was deactivated, and signs the admin out on every other device.

## Notes

* Receipts are stored in PostgreSQL, up to 4 MB each (Vercel's request limit). Photos are compressed on the device first, so a typical receipt is 200–400 KB. Neon's free tier (0.5 GB) holds roughly 1,500–2,500 receipts. Upgrade Neon, or move files to Vercel Blob, if you need more.
* Schema changes are additive (`CREATE … IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`), so redeploying never loses data.
* `scripts/make-icons.mjs` regenerates the icons in `public/`.
