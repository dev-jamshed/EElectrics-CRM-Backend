# Backend Deployment Guide (Hostinger & Cloud Hosts)

This guide covers deploying **E Electrics CRM Backend** (`EElectrics-CRM-Backend`) cleanly to **Hostinger Web Hosting (Node.js Web App / LiteSpeed Passenger)**, **Hostinger VPS**, or **Render**.

---

## Option 1: Hostinger Web Hosting (`crmbackend.eelectrics.co.uk`)

Host the backend alongside your frontend on the same Hostinger account using a dedicated free subdomain (`https://crmbackend.eelectrics.co.uk`):

### 1. Create the Node.js Web App in hPanel (Recommended for Git Auto-Build)
1. Go to **Hostinger hPanel → Websites → Add Website → Web App (Node.js)**.
2. Assign your backend subdomain: **`crmbackend.eelectrics.co.uk`**.
3. Connect GitHub repository **`dev-jamshed/EElectrics-CRM-Backend`** (`master` branch).
4. Configure build & startup:
   - **Node.js Version:** `20` or `22` LTS
   - **Build Command:** `npm run build` *(executes `prisma generate && nest build`)*
   - **Start Command:** `npm run start` *(executes `node dist/src/main.js`)*

*(If using LiteSpeed Passenger `.htaccess` directly inside a subdomain directory with `PassengerAppType node`, set `PassengerStartupFile dist/src/main.js`, build with `npm run build`, and trigger restarts via `touch tmp/restart.txt`.)*

> **Note:** Leave `NODE_ENV` unset during `npm install` (or ensure devDependencies install before build) so `prisma` and `@nestjs/cli` are available for `npm run build`.

### 2. Configure Environment Variables

Add the following variables in your Hostinger Web App settings (or `.env` outside public access):

```env
DATABASE_URL="file:/home/YOUR_USER/crm-data/dev.db"
CRM_DATA_DIR="/home/YOUR_USER/crm-data"
WEB_ORIGIN="https://newcrm.eelectrics.co.uk"
PUBLIC_APP_URL="https://newcrm.eelectrics.co.uk"
PUBLIC_API_URL="https://crmbackend.eelectrics.co.uk/api"

ADMIN_EMAIL="admin@eelectrics.co.uk"
ADMIN_PASSWORD="your-strong-admin-password"
AUTH_TOKEN="your-secure-random-bearer-token"

# SMTP + IMAP (Ports 465 / 587 / 993 are open on Hostinger Web Hosting)
MAIL_MAILER="smtp"
MAIL_HOST="mail.eelectrics.co.uk"
MAIL_PORT="465"
MAIL_ENCRYPTION="ssl"
MAIL_USERNAME="admin@eelectrics.co.uk"
MAIL_PASSWORD="your-mail-password"
MAIL_FROM_ADDRESS="admin@eelectrics.co.uk"
MAIL_FROM_NAME="E Electrics Ltd"

# Stripe & Woosmap
STRIPE_KEY="pk_live_or_test_..."
STRIPE_SECRET="sk_live_or_test_..."
WOOSMAP_API_KEY="woos-..."
WOOSMAP_REFERER="https://crm.eelectrics.co.uk/" # Must match allowed domain on your Woosmap key
```

### 3. Outbound Email on Hostinger
- Hostinger Web Hosting opens outbound SMTP ports **`465`** (`ssl`) and **`587`** (`tls`), while blocking port `25`.
- Keep `MAIL_PORT="465"` and `MAIL_ENCRYPTION="ssl"` so `MailTransportService` connects cleanly via `mail.eelectrics.co.uk` (or `smtp.hostinger.com`).
- Optional: To also use **Resend** or **Brevo** over HTTPS port `443`, set `RESEND_API_KEY` or `BREVO_API_KEY`.

### 4. Database Persistence Warning (SQLite vs Hostinger MySQL)
- Currently `prisma/schema.prisma` uses **SQLite** (`prisma/dev.db`), which is tracked in Git for initial demo data.
- On Hostinger Managed Node.js Web Apps, subsequent Git redeployments may overwrite `prisma/dev.db` inside the app workspace, or idle container resets may occur.
- **For long-term live production data:**
  1. Either create a free **MySQL database** in **Hostinger hPanel → Databases**, switch `provider = "mysql"` in `prisma/schema.prisma` (along with the `file:` URL check in `src/main.ts` / `src/common/prisma.service.ts`), run `npx prisma db push`, and point `DATABASE_URL` to MySQL,
  2. Or deploy on a **Hostinger VPS** with PM2 + persistent disk storage.

---

## Option 2: Hostinger VPS (Full Persistent Control with PM2 + Nginx)

If running on an Ubuntu Hostinger VPS:

```bash
git clone https://github.com/dev-jamshed/EElectrics-CRM-Backend.git /var/www/e-electrics-api
cd /var/www/e-electrics-api
cp .env.example .env
# Edit .env with nano .env

npm install
npx prisma db push
npm run build

pm2 start dist/src/main.js --name e-electrics-api
pm2 save
```

Proxy `https://api.yourdomain.com` to `http://127.0.0.1:4000` via Nginx + Certbot SSL.

---

## Option 3: Render Note

If deploying on **Render Free Tier**:
- Render Free Tier blocks all outbound SMTP ports (`25`, `465`, `587`).
- Add `RESEND_API_KEY` (with a verified domain or `RESEND_FROM_ADDRESS="onboarding@resend.dev"` for self-testing) or `BREVO_API_KEY` in Render Environment Variables so `MailTransportService` routes mail over HTTPS port `443`.

---

## Post-Deploy Verification

Run these checks once `https://crmbackend.eelectrics.co.uk` is live:

```bash
# 1. Verify authentication
curl -s -X POST "https://crmbackend.eelectrics.co.uk/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@eelectrics.co.uk","password":"YOUR_PASSWORD"}'

# 2. Verify Woosmap Post Code lookup
curl -s "https://crmbackend.eelectrics.co.uk/api/addresses/search?q=RM15%205DS"

# 3. Verify IMAP mailbox sync
curl -s -X POST -H "Authorization: Bearer YOUR_AUTH_TOKEN" \
  "https://crmbackend.eelectrics.co.uk/api/mailbox/sync"
```
