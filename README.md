# ReturnDesk

A full-stack customer returns, replacements, and refund operations desk built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM**, and **PostgreSQL**.

- **Live Deployed App:** [https://returndesk-ravi.netlify.app/](https://returndesk-ravi.netlify.app/)
- **Video Walkthrough:** [https://youtu.be/nVb3ZEBQ4-k?si=08-EKzLIFJCWw1uO](https://youtu.be/nVb3ZEBQ4-k?si=08-EKzLIFJCWw1uO)
- **GitHub Repository:** [https://github.com/RavikishanSingh/Returndesk](https://github.com/RavikishanSingh/Returndesk)

---

## Documentation

| Guide | Audience & Focus |
| :--- | :--- |
| **[Product & Operations Overview](docs/OVERVIEW.md)** | Clear product walkthrough, lifecycle journey, operational safeguards, and screen-by-screen tour |
| **[System Architecture & Engineering Decisions](docs/ARCHITECTURE.md)** | Layer boundaries, PostgreSQL constraints, serverless connection pooling, and design trade-offs |
| **[REST API Reference](docs/API_REFERENCE.md)** | Full endpoint contracts, query filters, error codes, and example payloads |

---

## Table of Contents

1. [Quick Start (Clean Machine)](#quick-start-clean-machine)
2. [Database Setup & Seed Script](#database-setup--seed-script)
3. [Project Structure](#project-structure)
4. [Data Model & PostgreSQL Constraints](#data-model--postgresql-constraints)
5. [Business Rules Matrix (Server-Enforced)](#business-rules-matrix-server-enforced)
6. [REST API Reference](#rest-api-reference)
7. [Design Decisions & Alternatives Not Chosen](#design-decisions--alternatives-not-chosen)
8. [Frontend Highlights & What Was Added Beyond Core Scope](#frontend-highlights--what-was-added-beyond-core-scope)
9. [Assumptions & Scope Boundaries](#assumptions--scope-boundaries)
10. [Deploying to Netlify](#deploying-to-netlify)
11. [Time Spent](#time-spent)

---

## Quick Start (Clean Machine)

### Prerequisites
- **Node.js** `20+` (developed and verified on Node `v22.17.0`) and **npm** `10+`
- A **PostgreSQL** `15+` database (Supabase, Neon, Docker, or local Postgres)

### 1. Clone & install
```bash
git clone https://github.com/RavikishanSingh/Returndesk.git
cd Returndesk
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and provide your PostgreSQL connection string:
```bash
cp .env.example .env
```

```env
DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
DATABASE_SSL="true"
```

> Set `DATABASE_SSL="false"` only if connecting to a local PostgreSQL server without TLS. Never commit `.env`.

### 3. Apply database schema & seed data
```bash
npm run db:migrate
npm run db:seed
```

### 4. Start the application
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000). Opening `/` redirects to `/login` for 1-click team sign-in (`Priya Nair`, `Marcus Vance`, or `Jordan Lee`) and enters the pre-seeded workspace.

For production mode:
```bash
npm run build
npm start
```

### 5. Run verification checks & tests
```bash
npm run typecheck
npm run lint
npm test
```

---

## Database Setup & Seed Script

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run db:generate` | `drizzle-kit generate` | Generates SQL migrations from `src/db/schema.ts` into `drizzle/` |
| `npm run db:migrate` | `tsx src/db/migrate.ts` | Applies `drizzle/0000_serious_roland_deschain.sql` from an empty database |
| `npm run db:seed` | `tsx src/db/seed.ts` | Populates a clean DB with **36 rows** (`35` active across all 5 statuses & 5 reasons, `1` historical soft-removed), ordered notes, and audit events |
| `npm run db:seed:reset` | `tsx src/db/seed.ts --reset` | Truncates tables, resets `return_request_ref_seq` to `1001`, and reseeds cleanly (works identically across Windows PowerShell, macOS, and Linux) |

> `npm run db:seed` safely skips if rows already exist; use `npm run db:seed:reset` whenever you want a fresh baseline.

---

## Project Structure

```text
docs/
  OVERVIEW.md                        # Plain-language product & workflow guide
  ARCHITECTURE.md                    # System design, DB constraints & serverless pooling
  API_REFERENCE.md                   # Complete REST endpoints & error envelope reference
drizzle/
  0000_serious_roland_deschain.sql   # Full DDL: enums, sequence, tables, CHECKs, partial unique index
src/
  app/
    api/
      health/route.ts                # PostgreSQL connectivity check
      requests/route.ts              # GET (SQL search/filter/sort/paging + analytics), POST (create)
      requests/export/route.ts       # GET RFC-4180 CSV export using shared SQL filters & sorting
      requests/[id]/route.ts         # GET detail, PATCH editable details, DELETE soft-remove
      requests/[id]/transition/route.ts  # POST lifecycle transition + Rule 2 approval validation
      requests/[id]/notes/route.ts   # POST append-only note (PATCH/PUT/DELETE return 405)
    login/page.tsx                   # Team sign-in screen (/login)
    requests/[id]/page.tsx           # Single request workspace inside shared AppSidebar shell
    page.tsx                         # Main Dashboard / Analytics / Returns Desk entry
  components/
    analytics-dashboard.tsx          # Animated KPIs, 14-day SVG inflow chart, resolution donut, activity feed
    app-sidebar.tsx                  # Shared obsidian navigation rail across / and /requests/[id]
    command-palette.tsx              # Cmd/Ctrl+K live search & quick commands
    create-request-modal.tsx         # Raise Return Request modal with surfaced server errors
    request-detail-view.tsx          # Detail page wrapper inside shared AppSidebar
    request-workspace.tsx            # Reusable detail/edit/workflow/notes/timeline workspace (page/drawer/split)
    return-desk-dashboard.tsx        # Main desk orchestrator (Table, Split Desk, mobile cards, CSV export)
    status-badge.tsx                 # Status/Reason/Resolution pills, avatars, copyable ref, formatters
  db/
    index.ts                         # Lazy singleton pg.Pool (SSL + keep-alive + error listener) & Drizzle client
    migrate.ts                       # Programmatic SQL migration runner
    schema.ts                        # Drizzle PostgreSQL schema, CHECKs, sequence, and indexes
    seed.ts                          # 36-row clean-start seed script
  lib/
    api/
      client.ts                      # Typed fetch client (never swallows errors) + CSV blob download helper
      errors.ts                      # Consistent JSON error envelope, UUID check, PG error mapping
    auth/
      demo-session.ts                # Team persona cookie helpers (UI session attribution only)
    domain/
      csv.ts                         # RFC-4180 CSV serializer with formula-injection neutralization
      returns.ts                     # Single source of truth: enums, state machine, Zod schemas, cents math
    services/
      return-service.ts              # Transactional Drizzle/SQL operations with row locking (FOR UPDATE)
tests/
  domain-rules.test.ts               # 13 unit tests for state machine, Rule 2, Rule 4/5 predicates, CSV escaping
  postgres-integration.test.ts       # 4 live PostgreSQL + API route integration tests across all 5 rules & CSV
```

---

## Data Model & PostgreSQL Constraints

1. **`return_requests`**:
   - Primary key `id` (`uuid`), unique human-readable `reference` (`RET-1001`, `RET-1002`, ...) generated by PostgreSQL sequence `return_request_ref_seq` (`START WITH 1001`) so concurrent inserts never collide and seeded rows advance the sequence automatically.
   - Customer & order metadata: `customer_name`, `customer_email`, `customer_phone` (nullable), `order_number`, `item_name`, `item_sku` (nullable), `quantity` (`CHECK (quantity >= 1)`), `reason` (`return_reason` enum), `issue_description`.
   - Lifecycle & financial columns: `status` (`return_status` enum, default `'Open'`), `resolution` (`return_resolution` enum), `refund_amount_cents` (`integer`, avoiding floating-point precision loss), `decided_at`, `completed_at`, `removed_at`, `created_at`, `updated_at`.
   - **Database `CHECK` (`chk_approval_resolution_consistency`)**:
     - `Open`, `In Review`, `Rejected` must have `resolution IS NULL AND refund_amount_cents IS NULL`.
     - `Approved`, `Completed` must have `resolution IS NOT NULL`, with `refund_amount_cents > 0` when `resolution = 'Refund'` and `refund_amount_cents IS NULL` for `Replacement` / `Store Credit`.
   - **Partial Unique Index (`uq_live_request_order_item`)**:
     - `UNIQUE ON (LOWER(TRIM(order_number)), LOWER(TRIM(item_name))) WHERE status IN ('Open', 'In Review', 'Approved') AND removed_at IS NULL`
     - Guarantees Rule 3 at the database level even under concurrent requests and differing whitespace/casing.
   - **Partial B-Tree Indexes**: `idx_requests_active_status_created`, `idx_requests_active_reason`, `idx_requests_active_order` (`WHERE removed_at IS NULL`).

2. **`return_notes`** (append-only):
   - Foreign key `request_id` → `return_requests.id` with `ON DELETE restrict`.
   - Indexed on `(request_id, created_at)` for chronological ordering.

3. **`return_events`** (append-only audit timeline):
   - Records `created`, `status_changed`, `details_updated`, `note_added`, and `removed` events with `from_status`, `to_status`, `actor_name`, `summary`, and `metadata` (`jsonb`).

---

## Business Rules Matrix (Server-Enforced)

Every rule lives canonically in [`src/lib/domain/returns.ts`](src/lib/domain/returns.ts) and is enforced transactionally in [`src/lib/services/return-service.ts`](src/lib/services/return-service.ts) with `SELECT ... FOR UPDATE` row locking:

| Rule | Requirement | Enforcement | HTTP Status & Error Code |
| --- | --- | --- | --- |
| **1. Status Flow** | Only `Open → In Review → Approved → Completed` and `Open → In Review → Rejected`; terminal states cannot move | `validateTransition()` + `ALLOWED_TRANSITIONS` map | `409` `INVALID_STATUS_TRANSITION` |
| **2. Approval Resolution** | `Approved` requires `Refund` (`refundAmount > 0`), `Replacement` (no refund), or `Store Credit` (no refund) | `validateTransition()` + PostgreSQL `chk_approval_resolution_consistency` | `422` `RESOLUTION_REQUIRED` / `REFUND_AMOUNT_REQUIRED` / `REFUND_AMOUNT_FORBIDDEN` / `RESOLUTION_ONLY_FOR_APPROVAL` |
| **3. One Live Request / Item** | Refuse new/edited duplicate live request for same `(orderNumber, itemName)` until earlier one is `Rejected`, `Completed`, or removed | `assertNoDuplicateLiveRequest()` + partial unique index `uq_live_request_order_item` (`23505` mapped cleanly) | `409` `DUPLICATE_LIVE_REQUEST` |
| **4. Locked Once Decided** | Customer & item details cannot be edited in `Approved`, `Rejected`, or `Completed`; notes allowed at any stage | `canEditDetails()` check inside `updateReturnRequest()`; `PATCH` rejects lifecycle fields | `409` `REQUEST_LOCKED`, `400` `LIFECYCLE_FIELD_NOT_EDITABLE` (notes: `405` on `PATCH`/`PUT`/`DELETE`) |
| **5. Soft Removal** | Never destroys DB rows; hides from list & returns `404` on fetch; legal only for `Open` or `Rejected` | `canRemoveRequest()` check sets `removed_at = NOW()`; `ON DELETE restrict` protects history | `409` `REMOVAL_NOT_ALLOWED`, `404` `REQUEST_NOT_FOUND` |

---

## REST API Reference

All failures return a consistent, machine-readable JSON envelope (never `200` with an error buried inside, never HTML error pages):

```json
{
  "error": {
    "code": "INVALID_STATUS_TRANSITION",
    "message": "Cannot transition request from 'Open' to 'Completed'. Allowed next status: In Review.",
    "details": {
      "currentStatus": "Open",
      "requestedStatus": "Completed",
      "allowedTransitions": ["In Review"]
    }
  }
}
```

| Method & Path | Purpose | Success | Notes |
| --- | --- | --- | --- |
| `GET /api/health` | Database connectivity probe | `200` | Returns `503` JSON if DB unreachable |
| `GET /api/requests` | Search (`search`), filter (`status`, `reason`), sort (`sortBy`, `sortOrder`), paginate (`page`, `pageSize`), plus SQL-aggregated `counts` & analytics | `200` | Rejects unknown enum/sort params with `400 INVALID_QUERY_PARAM` |
| `GET /api/requests/export` | Streams filtered/sorted active requests as RFC-4180 CSV | `200` | Uses same SQL query builder as `GET /api/requests`; neutralizes formula injection |
| `POST /api/requests` | Raises a new request (`Open` status, DB-generated `RET-XXXX`) | `201` | Refuses client-supplied `reference` (`400`) or non-`Open` `status` (`422`) |
| `GET /api/requests/:id` | Fetches single active request with chronological `notes` and `events` | `200` | Returns `400` on invalid UUID, `404` if missing or soft-removed |
| `PATCH /api/requests/:id` | Edits customer/order/item details while `Open` or `In Review` | `200` | Refuses decided requests (`409`), duplicate collisions (`409`), or lifecycle fields (`400`) |
| `DELETE /api/requests/:id` | Soft-removes `Open` or `Rejected` requests (`removed_at = NOW()`) | `200` | Refuses `In Review` / `Approved` / `Completed` (`409`); record stays in PostgreSQL |
| `POST /api/requests/:id/transition` | Transitions status (`toStatus`, optional `resolution`, `refundAmount`, `note`, `actorName`) | `200` | Enforces Rules 1 & 2 transactionally |
| `POST /api/requests/:id/notes` | Appends an immutable note at any active lifecycle stage | `201` | `PATCH` / `PUT` / `DELETE` return `405 NOTES_IMMUTABLE` |

---

## Design Decisions & Alternatives Not Chosen

- **Drizzle ORM (`pg`) vs Prisma / Raw String SQL**: Chose Drizzle ORM over Prisma so SQL expressions—parameterized `ILIKE` search, `COUNT(*) FILTER`, `generate_series` daily inflow aggregation, `LIMIT`/`OFFSET` pagination, and `SELECT ... FOR UPDATE` locks—stay transparent and directly inspectable without schema-engine codegen overhead. Chose Drizzle over un-typed raw SQL strings to keep DTO mapping and column refs type-safe.
- **Dedicated `POST /transition` Endpoint vs Overloading `PATCH`**: Separating detail edits (`PATCH /api/requests/:id`) from lifecycle transitions (`POST /api/requests/:id/transition`) prevents clients from accidentally or maliciously bypassing Rule 1/Rule 2/Rule 4 through partial updates, and makes HTTP status semantics (`409` conflict vs `422` approval invariant) unmistakable.
- **Integer Cents (`refund_amount_cents`) vs `FLOAT`/`DECIMAL`**: Storing cents as integers in PostgreSQL avoids binary floating-point rounding bugs while accepting clean decimal `refundAmount` values (`49.99`, max 2 decimals) at the JSON API boundary.
- **Single Source of Truth (`src/lib/domain/returns.ts`)**: Shared Zod schemas, transition tables, edit/removal predicates, and currency helpers are imported by services, route handlers, frontend components, and tests—eliminating duplicated validation logic.
- **Soft Delete (`removed_at`) + `ON DELETE restrict` vs Hard `DELETE`**: Guarantees taken-off-desk tickets never vanish from PostgreSQL, preserves all notes and audit events, and forces every query to respect `removed_at IS NULL`.
- **Single-Repo Next.js Route Handlers vs Separate Express Microservice**: Keeps frontend, shared TypeScript domain validation, and API handlers in one cohesive codebase that deploys cleanly with zero CORS complexity.

---

## Frontend Highlights & What Was Added Beyond Core Scope

- **Core Desk Requirements**: At-a-glance status badges, legal-actions-only buttons (both in list rows and detail view), 350ms debounced search with `AbortController`, skeleton loading / empty / retry error states, surfaced server error banners, and responsive layouts verified down to `375px` width.
- **Added Beyond Core Scope**:
  1. **Animated Analytics Dashboard (`Analytics` & `Dashboard` views)**: SQL-computed count-up KPIs (`Active Returns`, `Approval Rate`, `Avg Decision Time`, `Refund Exposure`), interactive 14-day inflow & approval SVG area chart, resolution mix donut, reason refund-impact bars, and recent activity feed.
  2. **Split Desk Workbench & Slide-Over Inspector**: Inspect and work requests side-by-side (`Split Desk` on `xl+`) or in a slide-over drawer (`Inspect`), alongside the full `/requests/[id]` detail page sharing the same obsidian sidebar shell.
  3. **Command Palette (`Ctrl+K` / `⌘K`) & Keyboard Shortcuts**: `/` focuses search, `N` opens New Return Request, `Escape` closes drawers/modals.
  4. **Server-Generated CSV Export**: Downloads filtered/sorted active requests from PostgreSQL via `GET /api/requests/export`.
  5. **Non-API-Blocking Sign-In (`/login`)**: Opening `/` or `/requests/[id]` directs users to a 1-click team sign-in screen attributing notes & transitions to the active agent, while `/api/*` remains open for direct API evaluation.
  6. **Automated Unit & Live PostgreSQL Integration Suite**: `17` tests (`tests/domain-rules.test.ts` + `tests/postgres-integration.test.ts`).

---

## Assumptions & Scope Boundaries

1. **Rule 3 uniqueness key & soft removal**: Live request uniqueness is checked case-insensitively on trimmed `(orderNumber, itemName)` across non-removed requests in `Open`, `In Review`, or `Approved`. Once `Rejected`, `Completed`, or removed (`removed_at IS NOT NULL`), a new request for that order & item is permitted.
2. **Customer reachability**: `customerEmail` is required and `customerPhone` is optional.
3. **Currency**: Refund amounts are modeled in USD (`$`).
4. **Authentication boundary**: `/login` provides lightweight team persona attribution via cookie (`returndesk_agent`) for the UI; ReturnDesk business data is stored strictly in PostgreSQL, and `/api/*` endpoints do not gate direct HTTP callers behind auth tokens so API rules can be evaluated directly.

---

## Deploying to Netlify

Next.js App Router applications with dynamic pages and API Route Handlers (`/api/requests`, `/api/requests/export`, `/api/health`) **must not** be deployed as a static `dist/` export. Netlify uses [`netlify.toml`](netlify.toml) (`command = "npm run build"`, `publish = ".next"`) and its Next.js Runtime (`@netlify/plugin-nextjs`) to deploy SSR pages and API Route Handlers as serverless functions.

1. In Netlify Dashboard → **Add new site** → **Import an existing project** → connect GitHub repo `RavikishanSingh/Returndesk`.
2. Keep the build settings detected from `netlify.toml` (`npm run build` / `.next`).
3. Under **Project configuration → Environment variables** (with **All scopes** and **All deploy contexts** on the free tier), add:
   - `DATABASE_URL` = your Supabase Session Pooler connection string
   - `DATABASE_SSL` = `true`
4. Trigger **Deploy project without cache** (or **Clear cache and deploy site**).

---

## Time Spent

~4.5 hours across PostgreSQL schema & migration design, business-rule service & API endpoints, automated Vitest unit + PostgreSQL integration suite, animated analytics dashboard & responsive UI, and verification.
