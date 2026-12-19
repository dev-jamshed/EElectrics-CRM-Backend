# E Electrics CRM — Backend API

NestJS v10 REST API, PDF/Email engine, Stripe payment handler, and IMAP/SMTP mailbox synchronization service for **E Electrics Ltd CRM**, powered by Prisma ORM.

---

## Core Capabilities

- **Documents Engine (`BKG`, `QTN`, `INV`):**
  - Atomic sequential numbering (`CountersService`) with revision cloning (`revisionNo`) and case file grouping.
  - Line item calculation, discounts, optional different Site / Occupier details (`hasOccupier`), and embedded attachments.
  - Direct inline client resolution & automatic client creation (`resolveClientId`).
- **Partial Payments & Stripe Integration:**
  - Tracks installment history (`PaymentRecord`) and calculates `paidAmount`, `partialPaymentAmount`, and `paymentStatus` (`NOT_PAID` | `PARTIALLY_PAID` | `PAID`).
  - Dynamic Stripe Checkout sessions charging exact partial link amounts or remaining balances, with automated callback settlement verification.
- **Resilient Email Transport (`MailTransportService`):**
  - Supports **SMTP (`nodemailer`)** on port `465`/`587` with 15-second timeouts (`mail.eelectrics.co.uk` / Hostinger / Gmail).
  - Supports **Resend** (official `resend` SDK with `idempotencyKey`, backoff retries on `429`/`5xx`, and `replyTo` handling) and **Brevo** over HTTPS port `443` (recommended when hosting on platforms like Render Free Tier that block outbound SMTP).
- **Two-Way Mailbox (`ImapFlow` + SSE):**
  - Connects via IMAP (`993`) to sync inbound replies, threads conversations by subject/document number, and pushes live updates via Server-Sent Events (`/api/mailbox/stream`).
- **UK Post Code House Lookup (`AddressesService`):**
  - Two-step Woosmap API proxy (`localities/autocomplete` → `localities/details`) returning all street properties for a postcode while handling domain Referer headers safely.
- **Public Customer Endpoints:**
  - Unauthenticated (`@Public()`) booking confirmation and Stripe checkout redirect/callback handlers.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | NestJS v10 + Express + TypeScript v5.6 |
| ORM & Database | Prisma v5 (`prisma/schema.prisma`, SQLite by default) |
| Email Outbound | `nodemailer` + official `resend` SDK v6 + Brevo REST API |
| Email Inbound | `imapflow` + `mailparser` + RxJS SSE |
| Payments | `stripe` SDK v22 |
| Validation | `class-validator` + `class-transformer` + `zod` |

---

## Project Structure

```text
├── prisma/
│   ├── schema.prisma                # Database schema & relations
│   ├── seed.ts                      # Initial demo client & booking seeder
│   ├── normalize-document-revisions.ts
│   └── dev.db                       # SQLite database file
├── data/
│   └── auth-users.json              # Managed team user accounts
├── src/
│   ├── main.ts                      # App bootstrap, CORS, prefix `/api`, PORT
│   ├── app.module.ts                # Root module + global AuthGuard
│   ├── common/
│   │   ├── common.module.ts         # @Global exports for shared services
│   │   ├── prisma.service.ts        # Prisma lifecycle + SQLite URL guard
│   │   ├── counters.service.ts      # Atomic BKG/QTN/INV sequence generator
│   │   └── mail-transport.service.ts # Unified SMTP / Resend / Brevo mailer
│   └── modules/
│       ├── auth/                    # Login, company settings, team management
│       ├── clients/                 # Client CRUD & analytics relations
│       ├── documents/               # Documents, payments, Stripe & document mail
│       ├── dashboard/               # KPI aggregates & recent work queue
│       ├── addresses/               # Woosmap UK postcode lookup proxy
│       ├── mailbox/                 # IMAP sync, IDLE watcher, replies, SSE
│       └── pdf/                     # Printable HTML/PDF invoice & quote renderer
├── .env.example                     # Environment variable reference
├── DEPLOYMENT.md                    # Hostinger Web App / VPS & Render guide
└── package.json
```

---

## Environment Variables

Copy `.env.example` to `.env` and fill in your values:

```env
# Database & Server
DATABASE_URL="file:./dev.db"
PORT=4000
WEB_ORIGIN="http://localhost:5173"
PUBLIC_APP_URL="http://localhost:5173"
PUBLIC_API_URL="http://localhost:4000/api"

# Authentication & Company Admin
ADMIN_EMAIL="admin@eelectrics.co.uk"
ADMIN_PASSWORD="change-me"
AUTH_TOKEN="modern-crm-local-token"

# Outbound / Inbound Mail (SMTP + IMAP)
MAIL_MAILER="smtp"
MAIL_HOST="mail.eelectrics.co.uk"
MAIL_PORT="465"
MAIL_USERNAME="admin@eelectrics.co.uk"
MAIL_PASSWORD="change-me"
MAIL_ENCRYPTION="ssl"
MAIL_FROM_ADDRESS="admin@eelectrics.co.uk"
MAIL_FROM_NAME="E Electrics Ltd"

# Optional HTTPS Email APIs (for hosts blocking SMTP ports 25/465/587)
# RESEND_API_KEY=""
# RESEND_FROM_ADDRESS=""
# BREVO_API_KEY=""
# BREVO_FROM_ADDRESS=""

# Stripe & Woosmap
STRIPE_KEY="pk_test_or_live_..."
STRIPE_SECRET="sk_test_or_live_..."
WOOSMAP_API_KEY="your-woosmap-key"
WOOSMAP_REFERER="https://crm.eelectrics.co.uk/"
```

---

## Local Setup & Commands

```bash
# Install dependencies (automatically runs prisma generate)
npm install

# Sync Prisma schema to SQLite database
npm run db:push

# Optional: seed initial data
npm run seed

# Start development server with hot reload
npm run dev
```

### All Scripts

| Script | Description |
|---|---|
| `npm run dev` | Starts NestJS in watch mode (`http://localhost:4000/api`) |
| `npm run build` | Runs `prisma generate && nest build` into `dist/` |
| `npm run start` | Runs compiled production server (`node dist/src/main.js`) |
| `npm run lint` | Runs ESLint over `src/**/*.ts` |
| `npm run db:generate` | Regenerates Prisma Client |
| `npm run db:push` | Pushes Prisma schema changes to the database |
| `npm run db:studio` | Launches Prisma Studio visual DB browser |
| `npm run seed` | Runs `prisma/seed.ts` |

---

## Key API Endpoints

All routes sit under `/api` and require `Authorization: Bearer <AUTH_TOKEN>` (except routes marked `@Public()`):

| Group | Key Endpoints | Auth |
|---|---|---|
| **Auth & Settings** | `POST /api/auth/login`, `GET /api/auth/me`, `GET/PUT /api/auth/settings`, `GET/POST/DELETE /api/auth/users` | Mixed (`login` public) |
| **Dashboard** | `GET /api/dashboard` | Bearer |
| **Clients** | `GET /api/clients`, `GET /api/clients/:id`, `POST /api/clients`, `PUT /api/clients/:id` | Bearer |
| **Documents** | `GET/POST /api/documents`, `GET/PUT/DELETE /api/documents/:id`, `POST /api/documents/:id/clone`, `POST /api/documents/:id/payments`, `POST /api/documents/:id/mark-paid`, `POST /api/documents/:id/send` | Bearer |
| **Mailbox** | `GET /api/mailbox/summary`, `GET /api/mailbox/threads`, `GET /api/mailbox/stream`, `POST /api/mailbox/sync`, `POST /api/mailbox/send`, `POST /api/mailbox/threads/:id/reply` | Bearer / `?token=` |
| **Addresses** | `GET /api/addresses/search?q=<postcode>` | `@Public()` |
| **PDF** | `GET /api/pdf/documents/:id`, `GET /api/pdf/documents/:id/download` | `@Public()` |
| **Public Portals** | `GET /api/public/bookings/:id`, `POST /api/public/bookings/:id/confirm`, `GET /api/public/payments/:id`, `GET /api/public/payments/:id/success` | `@Public()` |

---

## Deployment

See **[DEPLOYMENT.md](./DEPLOYMENT.md)** for production deployment instructions on **Hostinger Node.js Web App**, **Hostinger VPS**, and **Render**.
