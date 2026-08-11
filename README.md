# ruralClap — Nashik's Home Services App

An Urban Company (UrbanClap) style marketplace MVP for **Nashik, Maharashtra, India**.
Book trusted home services — salon at home, deep cleaning, plumbers, electricians, AC repair,
appliance repair, pest control, painting, carpentry and bridal beauty/mehndi — in 60 seconds.

Built as a modern full-stack app:

| Layer    | Stack                                                                            |
| -------- | -------------------------------------------------------------------------------- |
| Frontend | React 19 · Vite 6 · TypeScript · Tailwind CSS v4 · React Router 6 · lucide-react |
| Backend  | Node.js · Express REST API (`/api`) · JWT auth (bcryptjs)                        |
| Database | PostgreSQL 14 (local) · `pg` pool · idempotent schema + Nashik seed data         |

## Quick start

```bash
bun install          # install dependencies
bun run dev          # start dev server → http://localhost:3000
```

The dev server is a single process (Express + Vite middleware on one port). It binds
`0.0.0.0` and honors the `PORT` env var (default `3000`). On boot it **automatically
applies the schema and seeds data** if the database is empty, so no manual DB steps are
needed once Postgres is running.

### Local PostgreSQL (required)

```bash
service postgresql start
su postgres -c "psql -c \"ALTER USER postgres PASSWORD 'postgres';\""
su postgres -c "createdb ruralclap"     # once
```

If Postgres is unreachable at boot, the server tries to start the local service itself,
then fails fast with this exact guidance if it still can't connect.

## Scripts

| Script              | Purpose                                                   |
| ------------------- | --------------------------------------------------------- |
| `bun run dev`       | Start dev server (UI + API, HMR off for Freebuff)         |
| `bun run start`     | Production mode — serves `dist/` + API on one port        |
| `bun run build`     | Production build → static `dist/`                         || `bun run db:setup`| Apply schema + seed explicitly (`node server/db-cli.mjs`) |
| `bun run test`   | API tests (`node --test server/test/*.test.mjs`, throwaway Postgres DB)  |
| `bun run typecheck` | `tsc -b --noEmit`                                |
| `bun run format` | Prettier write (`src/`; `server/` is intentionally excluded) |
| `bun run format:check` | Prettier check — CI-friendly formatting gate |
| `bun run lint`   | ESLint (no config shipped yet — reserved for later)    |

## Environment variables

| Variable                                  | Required        | Default                                                 | Notes                                                                                                                                                                                     |
| ----------------------------------------- | --------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                            | No              | `postgres://postgres:postgres@localhost:5432/ruralclap` | Set to a hosted Postgres (e.g. Neon) for production                                                                                                                                       |
| `JWT_SECRET`                              | **Yes in prod** | `ruralclap-dev-secret-change-me` (dev only)             | The server **refuses to start in production** without it (the dev fallback is public in this repo)                                                                                        |
| `SEED_DEMO`                               | No              | demo on outside production                              | Seed demo accounts/bookings: `1` forces them even in prod, `0` disables them in dev                                                                                                       |
| `PORT`                                    | No              | `3000`                                                  | Injected automatically by Freebuff                                                                                                                                                        || `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | No | — | Razorpay test keys (dashboard.razorpay.com) enable **Pay online** at checkout. Without them the app falls back to pay-after-service (cash/UPI). |
| `VITE_GOOGLE_MAPS_API_KEY` | No | — | Optional. When set, the pro **Coverage** map uses Google Maps (Drawing Manager). Without it the free MapLibre GL + OpenStreetMap engine is used — covers India, no key or billing needed. |
| `KNOCK_API_KEY`  | No | — | Optional. Booking-lifecycle alerts (SMS/WhatsApp/email) go through [Knock](https://knock.app). Without it every event is still **audited** in the `notifications` table with status `skipped` and the in-app notification centre keeps working — only the outbound channels are silent. |

In Freebuff, add these via the **Keys / API keys** UI (never commit secrets).

## Demo accounts

| Role         | Email                   | Password      |
| ------------ | ----------------------- | ------------- |
| Customer     | `customer@ruralclap.in` | `password123` |
| Professional | `pro@ruralclap.in`      | `password123` |
| Admin        | `admin@ruralclap.in`    | `password123` |

- **Customer** — 4 sample bookings (completed + confirmed + cancelled) and a review.
- **Professional** — Rahul Wagh's profile with a live job queue (confirmed + in-progress jobs).
- **Admin** — full console: platform stats, partner approvals, booking management.

> Demo accounts and sample bookings use **public credentials** — they are seeded **only outside
> production** (`NODE_ENV=production` skips them). Force with `SEED_DEMO=1` (e.g. a staging box),
> or disable in dev with `SEED_DEMO=0`. The catalog (categories/services/providers) always seeds.

## Features (MVP)

- **Discovery** — landing page with search, 10 service categories, popular services, locality coverage
- **Service detail** — fixed prices in ₹, duration, included items, top rated professionals
- **Booking flow** — 4 steps: choose professional (or auto-match) → date & time slot → address → payment method → confirm
- **Online payments** — Razorpay Checkout (UPI, cards, netbanking) with server-side signature verification. Booking is confirmed first; if you skip or abandon payment it stays pay-after-service, and My Bookings offers a **Pay now** retry (payment status: pending → paid).
- **Auto-matching** — bookings without a chosen pro are assigned the best-rated verified professional, preferring the customer's locality, **restricted to pros whose coverage includes it**
- **Pro coverage (map-based geofencing)** — professionals draw the areas they serve on an interactive map (MapLibre GL + OpenStreetMap by default; Google Maps auto-activates with `VITE_GOOGLE_MAPS_API_KEY`). The server **hard-blocks** bookings outside a pro's drawn areas (direct pick → 400, auto-match only assigns covering pros, 409 when nobody covers the locality), while the booking UI only **warns** first and lets the server decide. Empty coverage = serves anywhere, so existing pros keep working until they draw. Localities carry centre coordinates that power the check (editable in the admin Locations tab). If the map can't render on a device (e.g. WebGL2 is unavailable), the tab never crashes — it shows the exact reason and falls back to a locality picker that builds neighbourhood zones around each chosen area's centre, so coverage can always be set or edited
- **Exact-address pin** — in the address step, customers can drop a pin on the booking map (the chosen pro's coverage area is drawn as a green overlay). The pin's exact coordinates win over the locality centre for the coverage gate and are stored on the booking; invalid pin coordinates are rejected outright. Locality remains the fallback when no pin is dropped
- **Promo codes** — admin-created percent/flat discounts with min-booking value, caps, per-user & global usage limits and validity windows; validated live on the service detail & booking pages (`?promo=CODE` pre-fills) and re-checked server-side at booking time, with the discount snapshotted on the booking
- **Booking integrity** — atomic slot guard (partial unique index + `ON CONFLICT`, so two simultaneous bookings can never double-book a pro+slot), server-enforced 2-hour free cancellation window, held/unverified pros can never be assigned
- **Notification centre** — in-app feed for customers and pros (booking confirmed, job assigned/started/completed, payment receipt) with deep links to the job, persisted unread state, and an audit row per send; alerts are optional via Knock (see env vars)
- **Coverage-aware matching** — "serves your area" badges on service detail, booking and pro profile pages (bulk coverage-check endpoint), a live coverage map in the booking address step, and a nudge to "any available professional" when no listed pro covers the customer's area
- **My Bookings** — status tracking, cancellation (with refunds visible when returned), post-service star rating + review
- **Professional dashboard** (`/dashboard`) — job queue with accept/start/complete actions, customer details, earnings & rating stats, a service-offerings picker (controls which catalog services they get matched for), and a **Coverage** tab to draw service areas on the map with live derived-locality chips
- **Admin console** (`/dashboard`, admin role) — tabbed console: platform stats & earnings, master services (categories) CRUD with cascade deactivation, service catalog CRUD (add/edit price & duration, popular flag, deactivate/reactivate), locations (service-area) management with pincodes + live/deactivate, per-service commission settings, payout approvals, partner verification + hold/release, all bookings with status/payment filters, real Razorpay refunds
- **Auth** — email/password with JWT (register, login, protected routes, `returnTo`), per-IP rate limiting on login/register, role checks re-read the database (a stale/forged token can never escalate)
- **Become a Professional** — partner application form (links to your account if signed in)
- **Search** — keyword-aware search across services, categories and Marathi names
- **Seed data** — 10 categories, 37 services, 14 Nashik professionals, reviews, sample bookings

## MCP server (AI agents)

A Model Context Protocol endpoint at **`POST /mcp`** lets AI agents (Claude Desktop, ChatGPT, custom
assistants) act as a signed-in **customer** or **professional** using the same tools the web app offers.

- **Transport** — Streamable HTTP (MCP spec). One endpoint, two personas: the persona comes from the
  same `Authorization: Bearer <token>` the web app issues at login, so there are no new credentials.
- **Auth hook** — a session is only created after the JWT is verified **against the database** (role +
  account existence re-checked at connect time), and every tool call re-mints a fresh token for the
  same user through the real Express routes — one business logic, two surfaces.
- **Role isolation** — each tool declares an allow-list (`customer` / `professional` / `admin`); a
  customer session can never invoke a pro tool and vice versa.
- **24 tools** — customers: search services, check coverage, validate promos, book/list/cancel,
  review, confirm pro arrival (OTP), manage saved addresses. Pros: view profile/stats/jobs/reviews,
  start/complete jobs, update profile/services/coverage, request payouts, read notifications.

To connect a desktop client, point it at the deployed URL and set the token as a header:

```json
{
  "mcpServers": {
    "ruralclap": {
      "type": "http",
      "url": "https://your-host/mcp",
      "headers": { "Authorization": "Bearer <your-login-token>" }
    }
  }
}
```

Quick smoke test from a terminal (an empty `initialize` handshake is enough to prove auth + transport):

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H 'Authorization: Bearer <token>' -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"cli","version":"1.0"}}}'
```

The token expires after 30 days (same as the web session). Tool input shapes are declared with Zod and
validated by the SDK before any request is made; `server/mcp/tools.mjs` is the single registry for
adding or changing a tool, and `server/test/mcp.test.mjs` covers the customer, pro and auth paths.

## Project structure

```
server/            Express API + Postgres bootstrap (plain JS, ESM)
  index.mjs        dev/prod server — exports createApp() so tests can boot the API in-process
  api.mjs          REST API entry — mounts the ./routes modules under /api
  mcp/             MCP server (Streamable HTTP) — index.mjs (transport + auth hook), tools.mjs (24-tool registry)
  routes/          per-domain route modules (catalog, auth, bookings, payments, providers, admin, wrap)
  routes/pro/      professional panel API — me.mjs (stats/jobs/payouts/CSV) + photos.mjs (work gallery)
  routes/admin/    admin console API — providers, bookings, services, categories, payouts, commission, export
  lib/             geo.mjs (coverage), notify.mjs (Knock alerts + audit), ratelimit.mjs, earnings.mjs (KEEP-SQL), pro.mjs (provider resolution)
  csv.mjs          shared CSV serialization (pro + admin earnings exports)
  test/            node:test API suite (public, smoke, notifications, commission, pagination) — throwaway Postgres DB per file
  db.mjs           pg pool + ensureDb() (schema + seed, auto-start local postgres)
  db-cli.mjs       `bun run db:setup` entry
  schema.sql       idempotent DDL
  seed.mjs         catalog seed + demo seed (dev only, see SEED_DEMO)
  auth.mjs         JWT + bcrypt helpers
  payments.mjs     Razorpay helpers (order creation + signature verification)
src/               React frontend
  pages/           Landing, Services, ServiceDetail, Booking, Bookings, Auth, BecomePro, Dashboard (customer view + role dispatcher)
  pages/Booking.tsx        thin composition over the useBooking hook
  pages/pro/       professional panel — ProDashboard shell + overview / jobs / services / coverage / earnings / reviews / profile sections
  pages/admin/     admin console — AdminDashboard shell + master services / overview / services / locations / commission / payouts / providers / bookings sections
                   admin/shared.tsx (TableShell, EditorDialog, SearchInput, useCrudEditor, matchesPay…)
  pages/dashboard-shared.tsx (StatCard, PageHeader, StatusBadge, Pagination, usePaged, TrendBars…)
  components/      Navbar, Footer, ServiceCard, ProviderCard, Toast, ui primitives (Button, Badge, Modal, FilterPills…)
  components/      AreaPicker, PromoInput, NotificationRow — shared widgets reused across pages
  components/booking/   the four wizard steps (ProfessionalStep, SlotStep, AddressStep, ConfirmStep) — BookingSteps.tsx re-exports them
  components/landing/   landing sections (Hero, CategoriesSection, PopularServices, HowItWorks, TrustSection, CoverageSection, ProCta)
  components/maps/      map engines — GoogleCoverageMap, MapLibreCoverageMap (+ EditorToolbar), CoverageMiniMap; CoverageMap.tsx picks the engine
  lib/             api client, constants, utils (fmtRating, formatINR…)
  lib/             hooks: useFetch, useBooking, usePromo, useCoverageCheck/coverageSummary, useMeta (useLocalities); download (downloadCsv)
  lib/types/       domain types split into auth / catalog / booking / providers / pro / admin / notifications (barrel at lib/types.ts)
  context/         AuthContext (JWT session)
```

## Roadmap ideas

- Reverse-geocode the dropped pin to auto-fill the locality field
- WhatsApp/SMS booking confirmations
- Weekly payout settlement & commission reporting (8.5–25% slabs)
- Provider mobile view / native apps
- Hosted Postgres (e.g. Neon) + production env config for real deployments
