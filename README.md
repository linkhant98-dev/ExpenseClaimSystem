# Expense Claims

Expense claims and approvals with petty cash, Telegram and email alerts, a dashboard, and reports. It runs as a web app on Vercel, and as iOS and Android apps built with Capacitor.

**Stack:** Next.js 16 (React 19), PostgreSQL (Neon), Vercel. Capacitor 7 for the mobile apps.

## Features

| Area | What it does |
|---|---|
| **Claims** | Each claim has a title, notes and an approver, plus any number of expense items (date, category, description, amount). You can save a claim as a draft, submit it, withdraw it, cancel it, or edit and resubmit it after a rejection. |
| **Receipts** | Take a photo with the camera, or choose screenshots, photos or PDFs. Large photos are shrunk on the phone before upload. |
| **Approval flow** | Submit → approver approves or rejects (a reason is required to reject) → finance pays. You cannot approve your own claim. **Two-level approval** is optional: claims at or above a set amount also need final approval from finance or admin. |
| **Petty cash** | Several funds, each with a custodian, a float and a low-balance alert level. Top-ups and count adjustments. Paying a claim *from petty cash* writes a ledger line linked to the claim, and payment is blocked if the fund is short. "Undo payment" adds a reversal line. The ledger shows a running balance and exports to Excel. |
| **Alerts** | Telegram and email on submit (to the approver), first approval, approve or reject (to the claimant), ready to pay (to finance), paid, and petty cash low. There is an optional company Telegram group, and finance emails get a copy. Each person turns their own channels on or off. |
| **Dashboard** | Total for the year, pending claims, claims for you to approve, claims waiting for payment, monthly chart, totals by category against budget, petty cash balances, and **total per year** across all years. |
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

The tables are created on the first request. Sign in with **admin / admin** and the app will ask you to change the password.

## Deploy to Vercel

1. Push this folder to a GitHub repository.
2. In Vercel, choose **Add New → Project** and import the repository. The framework (Next.js) is detected automatically.
3. Under **Storage → Create Database → Neon (Postgres)**, connect it to the project. This sets `DATABASE_URL`.
4. Under **Settings → Environment Variables**, add the following, then redeploy:

| Variable | Needed? | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Set by the Neon integration |
| `APP_URL` | recommended | e.g. `https://expense-claim.vercel.app`. Used for links in alerts |
| `ADMIN_PASSWORD` | optional | First admin password, used only when the database is empty (default `admin`) |
| `TELEGRAM_BOT_TOKEN` | for Telegram | Create a bot with **@BotFather** → `/newbot` |
| `RESEND_API_KEY` **or** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | for email | Gmail: `smtp.gmail.com`, port `465`, and an App Password |
| `MAIL_FROM` | for email | e.g. `Expense Claims <claims@yourcompany.com>` |

Region is set to `sin1` (Singapore) in `vercel.json`.

### Connect Telegram

* **Each person:** go to **Profile → Connect Telegram**, press **Start** in the bot chat, then press **"I pressed Start — check"**. The chat ID is saved and a confirmation message arrives in Telegram.
* **Company group (optional):** add the bot to the group and send any message there. Then go to **Settings → Telegram → Find chats → Use**, and save.
* **Settings → Alert log** shows every message sent, and any errors.

## Mobile apps (iOS and Android)

The native apps are a Capacitor shell that loads the live Vercel site. Every Vercel deploy updates the apps straight away, with no store release needed for normal changes. Inside the apps, the camera works for receipts, and downloads (Excel and ZIP) open the share sheet so you can save to Files or Drive, or send by email.

```bash
# 1. Point the apps at your production URL
export CAP_SERVER_URL=https://your-app.vercel.app
# (also change appId in capacitor.config.ts, e.g. com.yourcompany.expenses)

# 2. App icons and splash from assets/icon.png (1024×1024)
npx @capacitor/assets generate --iconBackgroundColor '#4f46e5'

# 3a. Android: needs Android Studio
npx cap sync android
npx cap open android        # Build → Generate Signed Bundle → upload the .aab to Google Play

# 3b. iOS: needs a Mac with Xcode and CocoaPods (brew install cocoapods)
npx cap add ios             # only the first time
npx cap sync ios
npx cap open ios            # set your Team, then Product → Archive → upload to App Store Connect
```

For iOS, add these to `ios/App/App/Info.plist` (the receipt camera and photo picker need them):

```xml
<key>NSCameraUsageDescription</key><string>Take photos of receipts for your expense claims.</string>
<key>NSPhotoLibraryUsageDescription</key><string>Attach receipt photos to your expense claims.</string>
```

The Android project is already in `android/` and has the camera permission.

The app is also a **PWA**. On a phone, opening the site and choosing *Add to Home Screen* installs it without the app stores.

## Notes

* Receipts are stored in PostgreSQL, up to 4 MB each (Vercel's request limit). Photos are compressed on the device first, so a typical receipt is 200–400 KB. Neon's free tier (0.5 GB) holds roughly 1,500–2,500 receipts. Upgrade Neon, or move files to Vercel Blob, if you need more.
* Schema changes are additive (`CREATE … IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`), so redeploying never loses data.
* `scripts/make-icons.mjs` regenerates the icons in `public/`.
