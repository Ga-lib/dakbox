# Dakbox

[![Checks](https://github.com/Ga-lib/dakbox/actions/workflows/checks.yml/badge.svg)](https://github.com/Ga-lib/dakbox/actions/workflows/checks.yml)

A letterbox for your website's forms. A static site can show a contact form, but it has nowhere to put the answers. Point the form at a Dakbox link and the messages land in one inbox.

It is a complete SaaS product: accounts and teams, plans and payments, usage limits, a public API and an admin dashboard.

**Live:** <https://dakbox.onrender.com> (type a message in the letterbox on the home page; no sign-up). The free server sleeps when nobody uses it, so the first load can take a minute.

![Home page with a red letterbox](docs/images/home.png)

## Try it in one minute

1. Send a message from the home page. It arrives in a private demo inbox, which is deleted after a day.
2. The demo has used 48 of its 50 messages. Send three more and the last ones are **locked**.
3. Upgrade with the test card. The locked messages open at once and an invoice appears.
4. On the billing page, let a renewal fail, then recover it.
5. Open the **admin side** to see revenue, growth and customers close to their limit. The demo shows made-up customers only.

| Inbox | Admin |
| --- | --- |
| ![Inbox with an open message](docs/images/inbox.png) | ![Admin dashboard with revenue and charts](docs/images/admin.png) |

## What is inside

| Part | What it does |
| --- | --- |
| Accounts and teams | Email sign-in, workspaces, owner and member roles, one-time invite links, seats per plan |
| Forms | HTML or JSON posts, spam folder, search, CSV export, allowed website, own thank-you page |
| Notifications | A free notification on your phone or computer for each new message, without an app store or email service |
| Plans | Free, Pro ($9) and Business ($29); upgrades pay only the difference, downgrades wait for the renewal |
| Usage limits | Messages, forms, seats and API calls. Messages over the limit are held, not lost |
| Payments | A built-in test provider, and a Stripe adapter that turns on with two settings |
| API | Keys, cursor pagination, rate limits, [OpenAPI file](https://dakbox.onrender.com/api/v1/openapi.json) |
| Webhooks | Signed, three tries, delivery log |
| Admin | Monthly revenue, sign-ups, plan mix, customers near their limit, suspend users, audit log |

## How a message is counted

```mermaid
flowchart LR
  A[Website form] --> B{Form open?<br/>Not too fast?}
  B -->|no| X[Clear error]
  B -->|yes| C{Spam?}
  C -->|yes| D[Spam folder<br/>not counted]
  C -->|no| E{Monthly count}
  E -->|under the limit| F[Inbox] --> G[Webhook]
  E -->|up to 20% over| H[Held until upgrade]
  E -->|more| X
```

The count goes up in one SQL statement that also checks the limit, so 20 messages at the same moment cannot slip past it. A test does exactly that.

## Decisions worth a look

- **One function changes plans.** Payment events from any provider become one shape and go through [`applyBillingEvent`](src/lib/billing/core.ts). Repeated events do nothing and late events cannot undo newer ones.
- **Webhooks cannot reach private networks.** The address is checked at the moment of connecting, not only when it is saved, so a later DNS change does not help an attacker. See [`webhooks.ts`](src/lib/webhooks.ts).
- **Notifications need no extra account.** They use the browser's own Web Push. The signing key comes from `AUTH_SECRET`, only the real push services are ever called, and signing out ends them. See [`push.ts`](src/lib/push.ts).
- **Every query is tied to the workspace.** Tests try to read and delete another customer's data through the API and the app.
- **No setup for development.** Without a `DATABASE_URL` the app starts PostgreSQL inside the Node process (PGlite). CI runs the same tests on PostgreSQL 17 as well.

More in [docs/decisions.md](docs/decisions.md).

## Run it

```bash
npm install
cp .env.example .env.local
npm run dev          # http://localhost:3000
```

```bash
npm test             # rules, billing, limits, access
npm run build
npx playwright install chromium
npm run e2e          # the whole product and an accessibility check, desktop and phone size
```

## Settings

| Variable | Needed | Notes |
| --- | --- | --- |
| `DATABASE_URL` | in production | Any PostgreSQL. Tables are created when the app starts. |
| `AUTH_SECRET` | in production | At least 32 random characters. The app refuses to start without it. |
| `APP_URL` | in production | The public address. On Render it is found by itself. |
| `ADMIN_SETUP_CODE` | once | Sign up, open `/setup-admin` and enter it to become the first admin. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | no | Real Stripe payments. Send webhooks to `/api/billing/stripe`. |
| `RESEND_API_KEY`, `EMAIL_FROM` | no | Turns on password reset emails. |

## Known limits

- Payments on the live site are in test mode. The Stripe adapter is tested with signed sample events, not with a live Stripe account.
- Without the email settings, addresses are not verified and a forgotten password cannot be reset.
- On an iPhone, notifications work only after adding Dakbox to the Home Screen. That is an Apple rule.
- Files cannot be sent through a form.
- On the free server, a message that arrives while it sleeps waits for the start, about a minute.

## Built with

Next.js 16, TypeScript, PostgreSQL (Neon), Drizzle ORM, Better Auth, Tailwind CSS, Vitest and Playwright. Everything runs on free plans.

[MIT license](LICENSE)
