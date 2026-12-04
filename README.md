# ReturnDesk

A full-stack customer returns and replacements operations desk built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM**, and **PostgreSQL**.

> **Repository:** [https://github.com/RavikishanSingh/Returndesk](https://github.com/RavikishanSingh/Returndesk)  
> **Live Deployment:** _Pending deployment (Netlify deployment ready once Netlify account is connected)_

---

## Quick Start (Clean Machine)

### 1. Prerequisites
- **Node.js** 20+ (tested on Node v22.17.0) and **npm** 10+
- A **PostgreSQL** 15+ database (e.g. Supabase, Neon, or local Postgres)

### 2. Install dependencies
```bash
npm install
```

### 3. Configure environment variables
Copy `.env.example` to `.env` and fill in your PostgreSQL connection string:
```bash
cp .env.example .env
```

```env
DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres"
DATABASE_SSL="true"
```

> **Note:** Set `DATABASE_SSL="false"` only if connecting to a local PostgreSQL server without TLS.

### 4. Create database schema from empty
Apply the SQL migration in `drizzle/0000_serious_roland_deschain.sql`:
```bash
npm run db:migrate
```

### 5. Seed sample data
Populate the database with **35 active requests** spread across all 5 statuses (`Open`, `In Review`, `Approved`, `Rejected`, `Completed`) and all 5 return reasons, plus ordered agent notes and 1 historical soft-removed record:
```bash
npm run db:seed
```
To wipe and reseed from scratch:
```bash
npm run db:seed:reset
```

### 6. Run the app
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

For production build & start:
```bash
npm run build
npm start
```

### 7. Run checks & tests
```bash
npm run typecheck
npm run lint
npm test
```
> When `DATABASE_URL` is configured in `.env`, `npm test` runs both pure domain-rule unit tests (`tests/domain-rules.test.ts`) and live PostgreSQL + API route handler integration tests (`tests/postgres-integration.test.ts`).

---

## Architecture & Design Decisions

### 1. Database Schema (`src/db/schema.ts` & `drizzle/0000_serious_roland_deschain.sql`)
- **`return_requests`**: Stores customer contact info, order number, item name/SKU, unit quantity, reason enum, status enum, optional resolution enum, integer `refund_amount_cents`, decision/completion/removal timestamps, and audit timestamps.
- **`return_notes`**: Append-only table referencing `return_requests.id` with `ON DELETE restrict`. Notes have no update or delete endpoints (`PATCH`/`PUT`/`DELETE` return `405`).
- **`return_events`**: Append-only status and audit timeline tracking request creation, detail edits, status transitions, notes added, and soft removals.
- **System-generated human-readable references**: Backed by a PostgreSQL sequence (`return_request_ref_seq` starting at `1001`) with column default `'RET-' || nextval('return_request_ref_seq')::text` and a `UNIQUE` constraint. Using a database sequence avoids race conditions and keeps references consistent between the app and seed script.
- **Integer cents (`refund_amount_cents`)**: Financial amounts are stored as integer cents rather than floating-point numbers to eliminate rounding errors, and converted to/from 2-decimal currency values in `src/lib/domain/returns.ts`.
- **Database-level invariants**:
  - `chk_quantity_positive`: `quantity >= 1`
  - `chk_approval_resolution_consistency`: enforces Rule 2 directly in PostgreSQL (`Open`/`In Review`/`Rejected` must have `NULL` resolution & refund; `Approved`/`Completed` must have a resolution, with `refund_amount_cents > 0` iff `resolution = 'Refund'`).
  - `uq_live_request_order_item`: partial unique index on `(LOWER(TRIM(order_number)), LOWER(TRIM(item_name))) WHERE status IN ('Open', 'In Review', 'Approved') AND removed_at IS NULL`, enforcing Rule 3 even under concurrent writes.

### 2. Query Layer Choice (Drizzle ORM + `pg`)
- Chose **Drizzle ORM (`drizzle-orm/node-postgres`)** over Prisma or raw string concatenation so every SQL query—including `ILIKE` search, multi-filter predicates, sorting, `LIMIT`/`OFFSET` pagination, `SELECT ... FOR UPDATE` row locking inside transactions, and `COUNT(*) FILTER` KPI aggregation—is explicit, parameterized, and easy to inspect.
- All list search, status/reason filtering, sorting, and paging happen in PostgreSQL (`src/lib/services/return-service.ts`), never in browser memory.

### 3. API Design & Error Semantics
| Endpoint | Purpose |
| --- | --- |
| `GET /api/requests` | Server-side search (`customer`, `email`, `phone`, `order`, `reference`), status & reason filters, sort, pagination, and live desk analytics |
| `GET /api/requests/export` | Download currently searched/filtered/sorted results directly from PostgreSQL as RFC-4180 CSV |
| `POST /api/requests` | Create a new return request (always starts `Open`, server generates `RET-XXXX` reference) |
| `GET /api/requests/:id` | Fetch single non-removed request with chronological notes and audit events |
| `PATCH /api/requests/:id` | Edit customer/order/item details (refused if decided; explicitly rejects lifecycle fields like `status` or `resolution`) |
| `DELETE /api/requests/:id` | Soft-remove from desk (`removed_at = NOW()`; only legal for `Open` or `Rejected`) |
| `POST /api/requests/:id/transition` | Execute state transition (`Open -> In Review -> Approved/Rejected`, `Approved -> Completed`) with Rule 2 validation |
| `POST /api/requests/:id/notes` | Append a note at any active stage (`PATCH`/`PUT`/`DELETE` return `405`) |
| `GET /api/health` | Database connectivity probe |

- **Dedicated `/transition` endpoint vs overloading `PATCH`**: Separating detail edits (`PATCH /api/requests/:id`) from lifecycle transitions (`POST /api/requests/:id/transition`) makes Rule 4 (locked details once decided) and Rule 2 (approval resolution invariants) unambiguous, and prevents clients from attempting to bypass workflow transitions via `PATCH`.
- **Consistent machine-readable error envelope**: Every refusal returns an appropriate HTTP status (`400` malformed JSON/schema/query params, `404` missing or soft-removed record, `405` immutable notes mutation, `409` illegal state transition / duplicate live request / locked record / ineligible removal, `422` approval resolution/refund invariant violation) with:
  ```json
  {
    "error": {
      "code": "INVALID_STATUS_TRANSITION",
      "message": "Cannot transition request from 'Open' to 'Completed'. Allowed next status: In Review.",
      "details": { "currentStatus": "Open", "requestedStatus": "Completed", "allowedTransitions": ["In Review"] }
    }
  }
  ```

### 4. Shared Domain Rules (`src/lib/domain/returns.ts`)
- Status enums, reason enums, resolution enums, transition state machine (`ALLOWED_TRANSITIONS`), edit/removal predicates (`canEditDetails`, `canRemoveRequest`), currency conversion, and Zod validation schemas live in one canonical module shared by services, route handlers, frontend components, and tests—avoiding duplicated validation logic.

### 5. Frontend UX
- **At-a-glance status & KPI overview**: Semantic status pills and a clickable status summary bar.
- **Legal actions only**: Both the list quick actions and `/requests/[id]` detail view derive offered controls directly from `allowedTransitions`, `canEdit`, and `canRemove`.
- **Debounced search**: 350ms debounce with `AbortController` cancellation so keystrokes never spam the API or race out-of-order responses.
- **Explicit loading, empty, and error states**: Skeleton placeholders, filter-aware empty states, and visible server error banners surfacing exact `error.message` and `error.code`.
- **Responsive down to 375px**: Desktop data table (`md:block`) switches to stacked mobile cards (`md:hidden`) without horizontal overflow.

---

## Assumptions & Trade-offs

1. **Rule 3 uniqueness key & removal interaction**: Uniqueness of live requests is checked case-insensitively on trimmed `(orderNumber, itemName)` across active requests in `Open`, `In Review`, or `Approved` status (`removed_at IS NULL`). If a previous request for that order/item is `Rejected`, `Completed`, or soft-removed from `Open`, a new request for that order/item is allowed.
2. **Customer contact fields**: `customerEmail` is required and `customerPhone` is optional, keeping API payloads predictable while recording reachable contact info.
3. **Currency**: Refund amounts are modeled in USD (`refundAmount` in dollars at the API boundary, stored as integer `refund_amount_cents`).
4. **Sign-In Flow (`/login`)**: Opening `/` or `/requests/[id]` redirects to `/login` when no session cookie is set, providing a 1-click team sign-in (`Priya Nair`, `Marcus Vance`, `Jordan Lee`) whose active agent name is automatically attributed to new notes and status transitions. All `/api/*` endpoints remain directly callable for automated API evaluation.
5. **What we added beyond core scope**: Automated unit and PostgreSQL/API integration tests (`vitest`), server-generated **CSV Export** (`GET /api/requests/export` with RFC-4180 escaping & formula-injection protection), an interactive **Analytics** dashboard (animated KPI count-ups, 14-day inflow & approval SVG trend chart, resolution mix donut, refund impact by reason, and recent activity feed), `⌘K` command palette, Split Desk workbench mode, unified sidebar shell across `/requests/[id]`, and an append-only `return_events` audit timeline.

---

## Deploying to Netlify

Next.js App Router applications with dynamic pages and API Route Handlers (`/api/requests`, `/api/health`) **must not** be deployed as a static `dist/` export. Netlify uses `netlify.toml` (`command = "npm run build"`, `publish = ".next"`) and its Next.js Runtime (`@netlify/plugin-nextjs`) to deploy SSR pages and API Route Handlers as serverless functions.

1. In Netlify Dashboard → **Add new site** → **Import an existing project** → connect GitHub repo `RavikishanSingh/Returndesk`.
2. Netlify automatically reads `netlify.toml` (`npm run build` / `.next`).
3. Under **Site configuration → Environment variables**, add:
   - `DATABASE_URL` = your Supabase Session Pooler connection string
   - `DATABASE_SSL` = `true`
4. Trigger **Deploy site** (or **Clear cache and deploy site**).

---

## Time Spent

~4 hours across architecture & PostgreSQL schema design, REST API & business-rule enforcement, animated analytics dashboard & login flow, automated unit/integration tests, and responsive UI verification.
