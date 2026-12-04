# ReturnDesk — System Architecture & Engineering Decisions

This document covers the technical architecture, PostgreSQL integrity guarantees, serverless database pooling model, and key design trade-offs powering ReturnDesk.

---

## Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Framework & UI** | Next.js `16.5.0` (App Router), React `19.3.1`, TypeScript `5` | Server-rendered workspace shells + dynamic API Route Handlers + interactive client workspace |
| **Styling & Icons** | Tailwind CSS `4.3.3`, Lucide React | Responsive layout (`375px` mobile through `xl+` Split Desk) |
| **Validation & Domain** | Zod `4.6.7`, custom domain module (`src/lib/domain/returns.ts`) | Shared schemas, state machine, edit/removal predicates, and currency math |
| **ORM & Database** | Drizzle ORM `0.45.4`, `pg` `8.23.1`, PostgreSQL `15+` (Supabase) | Type-safe SQL queries, migrations, enums, `CHECK` constraints, sequences, and partial indexes |
| **Testing** | Vitest `5.1.2` | Unit domain tests + live PostgreSQL API route integration tests |
| **Deployment** | Netlify (`@netlify/plugin-nextjs`) + Supabase Session Pooler | Serverless SSR & API execution with TLS Postgres connectivity |

---

## Request Flow & Layer Boundaries

ReturnDesk separates HTTP transport concerns, validation, transactional database orchestration, and persistence into clear layers so rules cannot diverge between the UI and direct API clients:

```mermaid
flowchart LR
    UI["Client UI<br/>(src/components/*)"] -->|"Typed Fetch<br/>src/lib/api/client.ts"| API["Next.js Route Handlers<br/>src/app/api/**"]
    HTTP["Direct REST Caller"] --> API
    API -->|"Zod + UUID + Body Parse<br/>src/lib/api/errors.ts"| SVC["Transactional Service Layer<br/>src/lib/services/return-service.ts"]
    SVC -->|"Pure Business Rules<br/>src/lib/domain/returns.ts"| SVC
    SVC -->|"Row-Locked Tx (FOR UPDATE)<br/>src/db/index.ts"| PG[("PostgreSQL<br/>CHECKs + Partial Unique Index")]
```

1. **Domain Layer (`src/lib/domain/returns.ts`, `src/lib/domain/csv.ts`)**
   Pure TypeScript rules with zero database dependencies: enum constants, `ALLOWED_TRANSITIONS`, `canEditDetails()`, `canRemoveRequest()`, `validateTransition()`, `dollarsToCents()` / `centsToDollars()`, Zod schemas, and RFC-4180 CSV serialization (`buildCsvDocument` / `formatCsvCell`).
2. **Service Layer (`src/lib/services/return-service.ts`)**
   Executes all mutations inside `database.transaction(...)` blocks with PostgreSQL row-level locks (`SELECT ... FOR UPDATE`), writes audit rows to `return_events` and notes to `return_notes`, and computes filtered listings and analytics directly in SQL.
3. **API Transport Layer (`src/app/api/**`, `src/lib/api/errors.ts`)**
   Validates JSON payloads, rejects invalid UUIDs or forbidden edit fields early, calls service functions, sets `Cache-Control: no-store` on dynamic responses, and maps domain, Zod, and PostgreSQL errors (`23505`, `23514`, `53300`/`57P01`) into a uniform `ApiErrorPayload`.

---

## PostgreSQL Schema & Integrity Guardrails

Defined canonically in `src/db/schema.ts` and materialized by `drizzle/0000_serious_roland_deschain.sql`:

### 1. Sequence-Backed Human References
- `return_request_ref_seq` (`START WITH 1001`, `INCREMENT BY 1`) generates `RET-1001`, `RET-1002`, etc. via column default `'RET-' || nextval('return_request_ref_seq')::text`.
- Because generation happens inside PostgreSQL, concurrent `POST /api/requests` calls never collide and clients cannot forge custom reference IDs.
- The seed script (`src/db/seed.ts`) aligns the sequence using `setval` so newly created requests never clash with seeded references.

### 2. Integer Financial Storage + Database `CHECK` Constraints
- Refund amounts are stored as integer cents (`refund_amount_cents`) to avoid IEEE-754 floating-point rounding drift.
- `chk_quantity_positive` enforces `quantity >= 1`.
- `chk_approval_resolution_consistency` mirrors Rule 2 at the database level:
  - `Open`, `In Review`, `Rejected` require `resolution IS NULL AND refund_amount_cents IS NULL`.
  - `Approved`, `Completed` require `resolution IS NOT NULL`, with `refund_amount_cents > 0` for `Refund` and `refund_amount_cents IS NULL` for `Replacement` / `Store Credit`.

### 3. Concurrency-Safe Duplicate Protection (`uq_live_request_order_item`)
- A partial unique expression index on `(LOWER(TRIM(order_number)), LOWER(TRIM(item_name))) WHERE status IN ('Open', 'In Review', 'Approved') AND removed_at IS NULL`.
- Even if two concurrent requests pass the service pre-check at the exact same millisecond, PostgreSQL rejects the second insert/update with SQLSTATE `23505`, which `handleApiError()` converts cleanly into `409 DUPLICATE_LIVE_REQUEST`.

### 4. Append-Only Audit & Soft Removal (`removed_at` + `ON DELETE restrict`)
- `return_notes` and `return_events` reference `return_requests.id` with `onDelete: 'restrict'` so history cannot be cascade-deleted.
- Soft-removing an `Open` or `Rejected` ticket sets `removed_at = NOW()` and logs a `'removed'` audit event, while every active query filters with `isNull(returnRequests.removedAt)`.

### 5. Read Performance Indexes
Partial B-tree indexes target active desk queries only (`WHERE removed_at IS NULL`):
- `idx_requests_active_status_created` on `(status, created_at)`
- `idx_requests_active_reason` on `(reason)`
- `idx_requests_active_order` on `(order_number)`
- `idx_notes_request_created` on `return_notes (request_id, created_at)`
- `idx_events_request_created` on `return_events (request_id, created_at)`

---

## Serverless PostgreSQL & Connection Pooling

When running Next.js API Route Handlers on Netlify serverless functions against Supabase Session Pooler (`aws-0-...pooler.supabase.com:5432`):

1. **Conservative Singleton Pool (`src/db/index.ts`)**:
   - Uses `globalThis.__returnDeskPool` to reuse one `pg.Pool` per warm function isolate across reloads/invocations.
   - Caps `max` connections to `2` in production (`3` in development) and enables `allowExitOnIdle: true` in production so idle serverless containers release session slots cleanly.
   - Strips wrapping quotes from `DATABASE_URL` and parses TLS mode from `DATABASE_SSL` so `.env` / platform UI paste differences don't cause silent connection failures.
2. **Sequential Aggregated Queries in `listReturnRequests()`**:
   - Instead of fanning out multiple parallel `Promise.all` queries that would open 5–6 concurrent TLS handshakes on a single cold request, `listReturnRequests()` executes sequentially on one pooled client:
     1. Main filtered/sorted/paginated query using window function `COUNT(*) OVER()` to fetch rows, per-row `notesCount`, and exact `totalItems` in one round trip.
     2. Conditional `FILTER` aggregations for status counts, reason counts, resolution mix, average decision hours, and total refund cents.
     3. `generate_series` daily inflow/approval series over the last 14 days (`CURRENT_DATE - INTERVAL '13 days'` to `CURRENT_DATE`).
     4. Recent activity feed joining `return_events` with active `return_requests`.

---

## Key Design Decisions & Alternatives Considered

| Decision | Choice Made | Why & Alternative Not Chosen |
| :--- | :--- | :--- |
| **Data Access** | Drizzle ORM + explicit SQL expressions | Full control over `FOR UPDATE`, `COUNT(*) OVER()`, `FILTER` aggregations, and `ILIKE` search with `escapeLikePattern()`, without Prisma schema-engine cold-start overhead or raw untyped SQL rows. |
| **Transition API** | Dedicated `POST /api/requests/:id/transition` | Prevents clients from sneaking `status` or `resolution` changes through `PATCH /api/requests/:id`; separates field edits (`409 REQUEST_LOCKED` / `400`) from state-machine checks (`409` / `422`). |
| **Rule 4 & Immutable Notes** | Detail updates locked in `Approved` / `Rejected` / `Completed`; `POST /notes` allowed anywhere; `PATCH`/`PUT`/`DELETE /notes` return `405` | Preserves order & customer integrity once an economic decision is made while keeping support investigation notes permanently tamper-proof. |
| **CSV Export Security** | Shared SQL filters (`exportReturnRequestsForCsv`) + formula neutralization | Guarantees exported CSV reflects exact queue filters/sorts without re-implementing filter logic; `formatCsvCell()` prepends `'` to untrusted cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r`. |
| **UI Auth Boundary** | Cookie persona session (`returndesk_agent`) gating UI pages only | Lets the UI attribute every transition and note to an agent without blocking direct `curl` / automated API callers against `/api/*`. |

---

## Automated Verification

The test suite runs with Vitest (`npm test`, configured with `60s` test timeouts in `vitest.config.mts` for remote PostgreSQL round-trips):

1. **`tests/domain-rules.test.ts`** — Pure unit tests verifying:
   - All legal and illegal transitions in `ALLOWED_TRANSITIONS` (Rule 1).
   - Resolution/refund requirements and precision checks (Rule 2).
   - `canEditDetails` and `canRemoveRequest` predicates (Rules 4 & 5).
   - Zod input validation and `formatCsvCell` RFC-4180 + formula-injection escaping.
2. **`tests/postgres-integration.test.ts`** — Live PostgreSQL & Next.js Route Handler integration tests verifying end-to-end persistence, locking, partial unique index collision (`409`), immutable notes (`405`), soft-removal restoration of order+item uniqueness, and CSV export headers.
