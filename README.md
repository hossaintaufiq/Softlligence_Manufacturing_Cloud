# Softlligence Manufacturing Cloud

Multi-tenant ERP for three kinds of business, each with its own web app, one
sign-in, and a separate console for the platform owner.

| App | Address | Who uses it |
| --- | --- | --- |
| Sign-in (SSO) | http://localhost:3000 | Every company user |
| Steel | http://localhost:3001 | Steel mills |
| Garments | http://localhost:3002 | Apparel factories |
| Retail | http://localhost:3003 | Shops and distributors |
| Super admin | http://localhost:3004 | Softlligence staff only |
| API | http://localhost:5000 | All of the above |

## Run it

Needs Node.js 20 or later.

```bash
npm run setup     # first time only
npm run dev       # API and all five apps
```

Open http://localhost:3000. Demo data is created on first start; `npm run seed`
resets it.

### Demo accounts

| Account | Password | Role |
| --- | --- | --- |
| manager@steel.com | steel123 | Steel, owner |
| plant@steel.com | demo1234 | Steel, plant manager |
| operator@steel.com | demo1234 | Steel, production operator |
| accounts@steel.com | demo1234 | Steel, accountant |
| manager@acme.com | manager123 | Garments, owner |
| merch@acme.com | demo1234 | Garments, merchandiser |
| supervisor@acme.com | demo1234 | Garments, line supervisor |
| manager@local.com | local123 | Retail, owner |
| cashier@local.com | demo1234 | Retail, cashier |
| stock@local.com | demo1234 | Retail, stock keeper |
| admin@softlligence.com | admin123 | Super admin (port 3004) |
| support@softlligence.com | support123 | Platform support (port 3004) |

These passwords are public. They are never created when `NODE_ENV=production`
unless you set `SEED_DEMO=true`.

## What each product covers

**Steel:** suppliers, purchase orders, weighbridge, scrap receipts, furnace
heats, billet casting, rolling mill, quality lab, downtime, power and gas,
customers, sales orders, dispatches, invoices, payments, expenses, employees,
attendance, live stock position.

**Garments:** buyers, orders, samples, costing, suppliers, material stock,
purchase orders, material issues, production plan, cutting, print and
embroidery, sewing, packing, quality inspections, letters of credit, shipments,
invoices, payments, expenses, employees, attendance, order tracker.

**Retail:** point of sale, sales, customers, deliveries, returns, products,
suppliers, purchases, stock adjustments, campaigns, reviews, invoices,
payments, expenses, employees, attendance.

**In all three:** a dashboard showing the whole process end to end, record
tracing (open a heat or an order and see everything linked to it), search,
filters, spreadsheet import, CSV export, printing, a report builder, financial
reports, activity log and team management.

## Roles and permissions

Every module has six permissions: view, create, edit, delete, approve, export.
Company-level access (financial reports, team, activity log, settings) is
granted separately.

* Each product ships with job roles (owner, managers, operators, accountant,
  HR, auditor).
* The company owner adds people, assigns roles, and can build custom roles with
  a permission grid under **Team and roles**.
* Nobody can grant more access than they have, and a company always keeps at
  least one owner.
* The API enforces every check. The apps only hide what would be refused.

The **super admin** console creates and suspends companies, resets user access,
shows and ends live sessions, manages platform staff, and downloads backups.

## Sign-in and sessions

* One sign-in covers the three products; you are sent to your company's app.
* A session lasts **30 minutes from sign-in**, then you sign in again. A warning
  appears two minutes before. Change it with `SESSION_TTL_MINUTES`.
* The super admin console has its own, separate session.
* Passwords are hashed with bcrypt. Five wrong attempts lock an account for 15
  minutes.
* The session token is in an httpOnly cookie; the server stores only its hash.

## Project layout

```text
backend/               One Express + TypeScript API (monolith)
  src/modules/         Each business module: fields, calculations, rules
  src/rbac/            Permissions and built-in roles
  src/auth/            Passwords, sessions, guards
  src/routes/          auth, workspace, team, platform
  test/                API tests
frontend/              npm workspaces
  apps/sso             Sign-in
  apps/steel           Steel app
  apps/garments        Garments app
  apps/retail          Retail app
  apps/admin           Super admin console
  packages/core        Shared design system and screens
```

### Adding a field or module

Modules are declared once in `backend/src/modules`. Add a field there and the
form, table, validation, export and permission grid pick it up with no frontend
change.

## Test

```bash
npm test
```

## Deploying

1. Copy `backend/.env.example` to `backend/.env`. Set `NODE_ENV=production`,
   `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `ALLOWED_ORIGINS`.
2. Serve everything over HTTPS (the session cookie is marked Secure in
   production).
3. If the apps are on subdomains, set `COOKIE_DOMAIN=.yourcompany.com` so one
   sign-in covers them.
4. When building the frontend set `API_URL` and
   `NEXT_PUBLIC_SSO_URL`, `NEXT_PUBLIC_STEEL_URL`,
   `NEXT_PUBLIC_GARMENTS_URL`, `NEXT_PUBLIC_RETAIL_URL`,
   `NEXT_PUBLIC_ADMIN_URL`.
5. `npm run build && npm start`.

### Frontend on Vercel

Create **five Vercel projects** from this repository, one per app. One project
cannot publish all five: if the Root Directory is `frontend`, every app builds
and the deployment then fails because there is no single output to publish.

| Project | Root Directory | Example domain |
|---|---|---|
| Sign in | `frontend/apps/sso` | `app.yourcompany.com` |
| Steel | `frontend/apps/steel` | `steel.yourcompany.com` |
| Garments | `frontend/apps/garments` | `garments.yourcompany.com` |
| Retail | `frontend/apps/retail` | `retail.yourcompany.com` |
| Super admin | `frontend/apps/admin` | `admin.yourcompany.com` |

Leave the build, output and install commands at their defaults. Give all five
projects the same environment variables, then redeploy:

```
API_URL=https://api.yourcompany.com
NEXT_PUBLIC_SSO_URL=https://app.yourcompany.com
NEXT_PUBLIC_STEEL_URL=https://steel.yourcompany.com
NEXT_PUBLIC_GARMENTS_URL=https://garments.yourcompany.com
NEXT_PUBLIC_RETAIL_URL=https://retail.yourcompany.com
NEXT_PUBLIC_ADMIN_URL=https://admin.yourcompany.com
```

**One sign-in needs a domain you own.** Browsers do not share cookies between
`*.vercel.app` addresses, so put the apps on subdomains of your own domain.

### API server

Run `backend/` on a host that stays running and keeps its disk (a VPS, or
Render or Railway with a persistent volume). Vercel functions do not keep the
data file. Build with `npm install && npm run build`, start with `npm start`,
and set:

```
NODE_ENV=production
ADMIN_EMAIL=you@yourcompany.com
ADMIN_PASSWORD=<a strong password>
COOKIE_DOMAIN=.yourcompany.com
ALLOWED_ORIGINS=https://app.yourcompany.com,https://steel.yourcompany.com,https://garments.yourcompany.com,https://retail.yourcompany.com,https://admin.yourcompany.com
DATA_FILE=/path/on/the/persistent/disk/db.json
```

### Before real customers use it

* **Database.** Data is kept in one JSON file (`backend/data/db.json`). That is
  fine for a demo or a single small business on one server. For more, move
  `backend/src/core/store.ts` to PostgreSQL.
* **Backups.** Schedule them; the super admin download is manual.
* **Password reset by email** is not built. Owners and platform support reset
  passwords from the apps.
