# Database

PostgreSQL 14 or later. On Vercel, use **Neon** (Vercel → Storage → Create Database → Neon), which sets `DATABASE_URL` for the project.

| File | What it is |
|---|---|
| `schema.sql` | Every table, index and column. Only adds, never drops, so it is safe to run again after each update. |
| `seed.sql` | Starting data: settings, the 4 built-in roles and their permissions, expense categories, payment methods, and the first admin (`admin` / `admin`, only if there are no users yet). |

Both files are generated from the app's code (`src/lib/schema.ts`, `perms.ts`, `seed.ts`) with `npm run db:export`, so they always match what the app expects. Don't edit them by hand.

## Three ways to set up the database (pick one)

**1. Do nothing.** On its first request after a deploy, the app creates the tables and starting data itself. This also updates the tables after every new version.

**2. One command**, from your computer:

```bash
DATABASE_URL="postgresql://…neon.tech/neondb?sslmode=require" npm run db:setup
```

You can also put `DATABASE_URL` in `.env.local` and run `npm run db:setup`. To choose the first admin, add `ADMIN_USERNAME=…` and `ADMIN_PASSWORD=…`; otherwise it is `admin` / `admin`. The command prints how many tables, users and claims there are.

**3. Neon's SQL editor.** Open your database in the Neon console, go to **SQL Editor**, and paste and run `schema.sql`, then `seed.sql`.

## Where the connection string is

Vercel → your project → **Storage** → the Neon database → **.env.local** tab → `DATABASE_URL`. Use the *pooled* address (the host contains `-pooler`) for the app. `db:setup` works with either.

## Also needed on Vercel

`APP_SECRET`: any long random string (`openssl rand -hex 32`). It encrypts the integration keys saved in **Settings → Integrations**. Set it once and never change it.

## Backups

Neon keeps point-in-time history (restore to any moment in the retention window: Neon console → **Restore**). For your own copy:

```bash
pg_dump "$DATABASE_URL" --format=custom --file=expense-claims-$(date +%F).dump
```

Receipts and the logo are stored in the database, so this one file contains everything.
