# ReturnDesk — REST API Reference

All endpoints live under `/api/*`, return `application/json` (except `GET /api/requests/export` which returns `text/csv`), and send `Cache-Control: no-store` so support desk state is never stale.

---

## Consistent Error Envelope

Every `4xx` and `5xx` error returns a structured `ApiErrorPayload` — never `200 OK` with an error field inside and never an HTML traceback:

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

### Standard Error Codes

| HTTP Status | `error.code` | When Returned |
| :--- | :--- | :--- |
| `400` | `INVALID_JSON` | Malformed JSON body or non-object payload |
| `400` | `INVALID_REQUEST_ID` | Path `:id` is not a valid UUID |
| `400` | `INVALID_QUERY_PARAM` | Unknown `status`, `reason`, `sortBy`, or `sortOrder` parameter |
| `400` | `VALIDATION_ERROR` | Zod schema failure or client-supplied `reference` on create |
| `400` | `LIFECYCLE_FIELD_NOT_EDITABLE` | `PATCH` includes `status`, `resolution`, `refundAmount`, `reference`, etc. |
| `404` | `REQUEST_NOT_FOUND` | Request ID does not exist or has already been soft-removed |
| `405` | `NOTES_IMMUTABLE` | `PATCH`, `PUT`, or `DELETE` sent to `/api/requests/:id/notes` |
| `409` | `INVALID_STATUS_TRANSITION` | Illegal state transition per Rule 1 |
| `409` | `DUPLICATE_LIVE_REQUEST` | Another active (`Open`, `In Review`, `Approved`) request exists for the same normalized `(orderNumber, itemName)` |
| `409` | `REQUEST_LOCKED` | Attempted `PATCH` detail edit while request is `Approved`, `Rejected`, or `Completed` |
| `409` | `REMOVAL_NOT_ALLOWED` | Attempted `DELETE` while request is `In Review`, `Approved`, or `Completed` |
| `422` | `RESOLUTION_REQUIRED` | Moving to `Approved` without `resolution` |
| `422` | `REFUND_AMOUNT_REQUIRED` | `Refund` approval missing positive `refundAmount` (> 0, <= 1,000,000, max 2 decimals) |
| `422` | `REFUND_AMOUNT_FORBIDDEN` | Non-zero/non-null `refundAmount` passed with `Replacement` or `Store Credit` |
| `422` | `RESOLUTION_ONLY_FOR_APPROVAL` | `resolution` or `refundAmount` passed on non-`Approved` transition |
| `422` | `INVALID_STATUS_TRANSITION` | `POST /api/requests` attempted with a `status` other than `'Open'` |
| `422` | `VALIDATION_ERROR` | Database `CHECK` violation (`23514`) |
| `503` | `DATABASE_UNAVAILABLE` / `DATABASE_BUSY` | Postgres unreachable (`/api/health`) or pool contention/timeout (`53300`, `57P01`, `ETIMEDOUT`, `ECONNRESET`) |
| `500` | `INTERNAL_ERROR` | Unhandled server error |

---

## Endpoints

### 1. Health Probe — `GET /api/health`

Verifies PostgreSQL connectivity and counts active (`removed_at IS NULL`) requests.

**Response `200 OK`**
```json
{
  "ok": true,
  "database": "connected",
  "activeRequests": 35,
  "timestamp": "2026-12-04T15:00:00.000Z"
}
```

---

### 2. List & Analytics — `GET /api/requests`

Returns paginated active requests alongside SQL-computed status counts, 14-day inflow points, reason refund metrics, and recent activity.

#### Query Parameters

| Param | Default | Notes |
| :--- | :--- | :--- |
| `search` | — | Optional trimmed query (max 120 chars); case-insensitive SQL `ILIKE` match on `reference`, `customerName`, `customerEmail`, `orderNumber`, `itemName`, or `itemSku` |
| `status` | all | Single value, comma-separated, or repeated params (`Open`, `In Review`, `Approved`, `Rejected`, `Completed`) |
| `reason` | all | Single value, comma-separated, or repeated params (`Damaged`, `Wrong Item`, `Size Issue`, `Not As Described`, `Changed Mind`) |
| `sortBy` | `createdAt` | One of: `createdAt`, `updatedAt`, `reference`, `status`, `customerName`, `refundAmount` |
| `sortOrder` | `desc` | `asc` or `desc` |
| `page` | `1` | Integer >= `1` |
| `pageSize` | `10` | Integer `1`..`50` |

**Response `200 OK`** (shape abbreviated)
```json
{
  "items": [
    {
      "id": "b7c0c1f2-...",
      "reference": "RET-1035",
      "customerName": "Ananya Iyer",
      "customerEmail": "ananya.iyer@example.com",
      "customerPhone": "+1 (415) 555-0142",
      "orderNumber": "ORD-9042",
      "itemName": "Ergonomic Seat Cushion",
      "itemSku": "FRD-CUSH-01",
      "quantity": 1,
      "reason": "Size Issue",
      "issueDescription": "Too firm for office chair.",
      "status": "In Review",
      "resolution": null,
      "refundAmount": null,
      "refundAmountCents": null,
      "decidedAt": null,
      "completedAt": null,
      "createdAt": "2026-12-04T10:12:00.000Z",
      "updatedAt": "2026-12-04T10:15:00.000Z",
      "notesCount": 2,
      "allowedTransitions": ["Approved", "Rejected"],
      "canEdit": true,
      "canRemove": false
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 10,
    "totalItems": 35,
    "totalPages": 4
  },
  "counts": {
    "total": 35,
    "open": 9,
    "inReview": 8,
    "approved": 7,
    "rejected": 5,
    "completed": 6,
    "totalRefundCents": 64250,
    "avgDecisionHours": 14.2,
    "approvalRatePct": 72,
    "reasons": { "damaged": 8, "wrongItem": 6, "sizeIssue": 9, "notAsDescribed": 7, "changedMind": 5 },
    "resolutions": { "refund": 8, "replacement": 3, "storeCredit": 2 },
    "dailyVolume": [],
    "refundByReason": [],
    "recentActivity": []
  }
}
```

---

### 3. Raise Return Request — `POST /api/requests`

Creates a new request strictly in `'Open'` status with a sequence-generated `RET-XXXX` reference and logs a `'created'` audit event.

#### Request Body

| Field | Required | Rules |
| :--- | :--- | :--- |
| `customerName` | Yes | `2..120` chars (internal whitespace collapsed) |
| `customerEmail` | Yes | Valid email, normalized to lowercase, max `160` chars |
| `customerPhone` | No | Nullable, max `40` chars, >= `7` digits (`+\d\s().-`) |
| `orderNumber` | Yes | `2..60` chars |
| `itemName` | Yes | `2..160` chars |
| `itemSku` | No | Nullable, max `60` chars |
| `quantity` | Yes | Whole integer `1..1000` |
| `reason` | Yes | One of `Damaged`, `Wrong Item`, `Size Issue`, `Not As Described`, `Changed Mind` |
| `issueDescription` | No | Nullable, max `2000` chars |

> Supplying `reference` returns `400 VALIDATION_ERROR`; supplying a non-`'Open'` `status` returns `422 INVALID_STATUS_TRANSITION`.

**Response `201 Created`**
Includes header `Location: /api/requests/<uuid>` and body `{ "request": ReturnRequestDetailDto }`.

---

### 4. Fetch Single Request — `GET /api/requests/:id`

Returns `{ "request": ReturnRequestDetailDto }` containing full request metadata plus chronological `notes` and `events`. Returns `400 INVALID_REQUEST_ID` for non-UUID IDs and `404 REQUEST_NOT_FOUND` if missing or soft-removed.

---

### 5. Edit Request Details — `PATCH /api/requests/:id`

Updates editable customer, order, item, quantity, reason, or issue description fields **only while the request is `Open` or `In Review`**.

- Sending lifecycle fields (`status`, `resolution`, `refundAmount`, `refundAmountCents`, `reference`, `removedAt`, `decidedAt`, `completedAt`, `id`) returns `400 LIFECYCLE_FIELD_NOT_EDITABLE`.
- Editing a ticket in `Approved`, `Rejected`, or `Completed` returns `409 REQUEST_LOCKED`.
- Changing `(orderNumber, itemName)` to match another active request returns `409 DUPLICATE_LIVE_REQUEST`.

**Response `200 OK`**
`{ "request": ReturnRequestDetailDto }`, with a `'details_updated'` audit event appended whenever at least one field changed.

---

### 6. Soft-Remove Request — `DELETE /api/requests/:id`

Sets `removed_at = NOW()` and appends a `'removed'` audit event **only if status is `Open` or `Rejected`**. Historical database rows, notes, and events are never destroyed.

**Response `200 OK`**
```json
{
  "removed": true,
  "id": "b7c0c1f2-...",
  "reference": "RET-1035",
  "status": "Open"
}
```

Attempting removal in `In Review`, `Approved`, or `Completed` returns `409 REMOVAL_NOT_ALLOWED`.

---

### 7. Transition Lifecycle Stage — `POST /api/requests/:id/transition`

Moves a ticket along the fixed state machine (`Open → In Review → Approved / Rejected`, `Approved → Completed`) using row-level `FOR UPDATE` locking.

#### Request Body
```json
{
  "toStatus": "Approved",
  "resolution": "Refund",
  "refundAmount": 49.99,
  "note": "Verified photo of shipping damage.",
  "actorName": "Priya Nair"
}
```

- `toStatus` (required): `'Open' | 'In Review' | 'Approved' | 'Rejected' | 'Completed'`
- `resolution` (required iff `toStatus === 'Approved'`): `'Refund' | 'Replacement' | 'Store Credit'`
- `refundAmount` (required iff `resolution === 'Refund'`): finite number `> 0`, `<= 1000000`, at most 2 decimal places
- `note` (optional): appended atomically inside the same transaction
- `actorName` (optional, default `'Support Agent'`): `2..80` chars

**Response `200 OK`**
`{ "request": ReturnRequestDetailDto }`

---

### 8. Append Internal Note — `POST /api/requests/:id/notes`

Appends an immutable internal note at **any active stage** (including `Approved`, `Rejected`, and `Completed`) and records a `'note_added'` timeline event.

#### Request Body
```json
{
  "authorName": "Marcus Vance",
  "body": "Customer confirmed replacement shipping address."
}
```

**Response `201 Created`**
`{ "note": ReturnNoteDto, "request": ReturnRequestDetailDto }`

> **Immutability:** `PATCH`, `PUT`, and `DELETE` against `/api/requests/:id/notes` always return `405 Method Not Allowed` with code `NOTES_IMMUTABLE`.

---

### 9. Export Filtered CSV — `GET /api/requests/export`

Accepts the same `search`, `status`, `reason`, `sortBy`, and `sortOrder` query parameters as `GET /api/requests` and streams up to `5000` active rows as RFC-4180 CSV (`Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="returndesk-returns-YYYY-MM-DD.csv"`).

Columns exported:
`Reference`, `Status`, `Reason`, `Resolution`, `RefundAmountUSD`, `CustomerName`, `CustomerEmail`, `CustomerPhone`, `OrderNumber`, `ItemName`, `ItemSKU`, `Quantity`, `NotesCount`, `IssueDescription`, `CreatedAt`, `UpdatedAt`.
