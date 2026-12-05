import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb, type AppDatabase } from '@/db';
import {
  returnEvents,
  returnNotes,
  returnRequests,
  type ReturnEventRow,
  type ReturnNoteRow,
  type ReturnRequestRow,
} from '@/db/schema';
import {
  canEditDetails,
  canRemoveRequest,
  centsToDollars,
  DomainRuleError,
  getAllowedTransitions,
  validateTransition,
  type CreateNoteInput,
  type CreateRequestInput,
  type ListRequestsQuery,
  type ReturnResolution,
  type ReturnStatus,
  type TransitionRequestInput,
  type UpdateRequestInput,
} from '@/lib/domain/returns';

export interface ReturnNoteDto {
  id: string;
  requestId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface ReturnEventDto {
  id: string;
  requestId: string;
  eventType: ReturnEventRow['eventType'];
  fromStatus: ReturnStatus | null;
  toStatus: ReturnStatus | null;
  actorName: string;
  summary: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface ReturnRequestSummaryDto {
  id: string;
  reference: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  orderNumber: string;
  itemName: string;
  itemSku: string | null;
  quantity: number;
  reason: ReturnRequestRow['reason'];
  issueDescription: string | null;
  status: ReturnStatus;
  resolution: ReturnResolution | null;
  refundAmount: number | null;
  refundAmountCents: number | null;
  decidedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  notesCount: number;
  allowedTransitions: readonly ReturnStatus[];
  canEdit: boolean;
  canRemove: boolean;
}

export interface ReturnRequestDetailDto extends ReturnRequestSummaryDto {
  notes: ReturnNoteDto[];
  events: ReturnEventDto[];
}

export interface DailyVolumePoint {
  date: string;
  label: string;
  total: number;
  approved: number;
}

export interface ReasonMetric {
  reason: ReturnRequestRow['reason'];
  count: number;
  refundCents: number;
}

export interface RecentActivityItem {
  id: string;
  requestId: string;
  reference: string;
  customerName: string;
  eventType: ReturnEventRow['eventType'];
  actorName: string;
  summary: string;
  createdAt: string;
}

export interface DeskCountsDto {
  total: number;
  open: number;
  inReview: number;
  approved: number;
  rejected: number;
  completed: number;
  totalRefundCents: number;
  avgDecisionHours: number | null;
  approvalRatePct: number;
  reasons: {
    damaged: number;
    wrongItem: number;
    sizeIssue: number;
    notAsDescribed: number;
    changedMind: number;
  };
  resolutions: {
    refund: number;
    replacement: number;
    storeCredit: number;
  };
  dailyVolume: DailyVolumePoint[];
  refundByReason: ReasonMetric[];
  recentActivity: RecentActivityItem[];
}

export interface ListReturnRequestsResult {
  items: ReturnRequestSummaryDto[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  counts: DeskCountsDto;
}

// Escape LIKE wildcards so customer/reference searches always match literally.
function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, '\\$&');
}

function serializeNote(row: ReturnNoteRow): ReturnNoteDto {
  return {
    id: row.id,
    requestId: row.requestId,
    authorName: row.authorName,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeEvent(row: ReturnEventRow): ReturnEventDto {
  return {
    id: row.id,
    requestId: row.requestId,
    eventType: row.eventType,
    fromStatus: row.fromStatus,
    toStatus: row.toStatus,
    actorName: row.actorName,
    summary: row.summary,
    metadata: row.metadata ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeSummary(
  row: ReturnRequestRow,
  notesCount: number
): ReturnRequestSummaryDto {
  return {
    id: row.id,
    reference: row.reference,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    customerPhone: row.customerPhone,
    orderNumber: row.orderNumber,
    itemName: row.itemName,
    itemSku: row.itemSku,
    quantity: row.quantity,
    reason: row.reason,
    issueDescription: row.issueDescription,
    status: row.status,
    resolution: row.resolution,
    refundAmount: centsToDollars(row.refundAmountCents),
    refundAmountCents: row.refundAmountCents,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    notesCount,
    allowedTransitions: getAllowedTransitions(row.status),
    canEdit: canEditDetails(row.status),
    canRemove: canRemoveRequest(row.status),
  };
}

async function fetchDetailInTx(
  tx: AppDatabase,
  id: string
): Promise<ReturnRequestDetailDto | null> {
  const [row] = await tx
    .select()
    .from(returnRequests)
    .where(and(eq(returnRequests.id, id), isNull(returnRequests.removedAt)))
    .limit(1);

  if (!row) return null;

  const [notes, events] = await Promise.all([
    tx
      .select()
      .from(returnNotes)
      .where(eq(returnNotes.requestId, id))
      .orderBy(asc(returnNotes.createdAt), asc(returnNotes.id)),
    tx
      .select()
      .from(returnEvents)
      .where(eq(returnEvents.requestId, id))
      .orderBy(asc(returnEvents.createdAt), asc(returnEvents.id)),
  ]);

  return {
    ...serializeSummary(row, notes.length),
    notes: notes.map(serializeNote),
    events: events.map(serializeEvent),
  };
}

/**
 * Checks Rule 3 ahead of insert/update to report the conflicting ticket reference clearly;
 * partial index `uq_live_request_order_item` remains the concurrency backstop.
 */
async function assertNoDuplicateLiveRequest(
  tx: AppDatabase,
  orderNumber: string,
  itemName: string,
  excludeId?: string
): Promise<void> {
  const filters: SQL[] = [
    isNull(returnRequests.removedAt),
    inArray(returnRequests.status, ['Open', 'In Review', 'Approved']),
    sql`LOWER(TRIM(${returnRequests.orderNumber})) = LOWER(TRIM(${orderNumber}))`,
    sql`LOWER(TRIM(${returnRequests.itemName})) = LOWER(TRIM(${itemName}))`,
  ];

  if (excludeId) {
    filters.push(ne(returnRequests.id, excludeId));
  }

  const [existing] = await tx
    .select({
      id: returnRequests.id,
      reference: returnRequests.reference,
      status: returnRequests.status,
      orderNumber: returnRequests.orderNumber,
      itemName: returnRequests.itemName,
    })
    .from(returnRequests)
    .where(and(...filters))
    .limit(1);

  if (existing) {
    throw new DomainRuleError(
      409,
      'DUPLICATE_LIVE_REQUEST',
      `A live return request (${existing.reference}, status: ${existing.status}) already exists for "${existing.itemName}" on order "${existing.orderNumber}". Close or remove it before creating another.`,
      {
        existingId: existing.id,
        existingReference: existing.reference,
        existingStatus: existing.status,
        orderNumber: existing.orderNumber,
        itemName: existing.itemName,
      }
    );
  }
}

function buildListWhereClause(
  query: Pick<ListRequestsQuery, 'search' | 'statuses' | 'reasons'>
): SQL | undefined {
  const conditions: SQL[] = [isNull(returnRequests.removedAt)];

  if (query.search) {
    const pattern = `%${escapeLikePattern(query.search)}%`;
    const searchCondition = or(
      ilike(returnRequests.reference, pattern),
      ilike(returnRequests.orderNumber, pattern),
      ilike(returnRequests.customerName, pattern),
      ilike(returnRequests.customerEmail, pattern),
      ilike(returnRequests.customerPhone, pattern)
    );
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  if (query.statuses.length > 0) {
    conditions.push(inArray(returnRequests.status, query.statuses));
  }

  if (query.reasons.length > 0) {
    conditions.push(inArray(returnRequests.reason, query.reasons));
  }

  return and(...conditions);
}

function buildPrimarySortExpr(
  sortBy: ListRequestsQuery['sortBy'],
  sortOrder: ListRequestsQuery['sortOrder']
) {
  const sortDirection = sortOrder === 'asc' ? asc : desc;
  switch (sortBy) {
    case 'updatedAt':
      return sortDirection(returnRequests.updatedAt);
    case 'reference':
      return sortDirection(returnRequests.reference);
    case 'status':
      return sortDirection(returnRequests.status);
    case 'customerName':
      return sortDirection(returnRequests.customerName);
    case 'refundAmount':
      return sortDirection(
        sql<number>`COALESCE(${returnRequests.refundAmountCents}, -1)`
      );
    case 'createdAt':
    default:
      return sortDirection(returnRequests.createdAt);
  }
}

// Explicitly qualify return_requests.id so PostgreSQL binds the correlated subquery
// to the outer request row instead of return_notes.id when "id" exists in both tables.
function notesCountSubquery() {
  return sql<number>`(
    SELECT COUNT(*)::int
    FROM return_notes
    WHERE return_notes.request_id = return_requests.id
  )`;
}

/**
 * Fetches a paginated, SQL-filtered request page alongside desk metrics and 14-day analytics.
 */
export async function listReturnRequests(
  query: ListRequestsQuery,
  database: AppDatabase = getDb()
): Promise<ListReturnRequestsResult> {
  const whereClause = buildListWhereClause(query);
  const primarySortExpr = buildPrimarySortExpr(query.sortBy, query.sortOrder);

  const offset = (query.page - 1) * query.pageSize;

  // Run queries sequentially to share a single pooled connection cleanly on serverless
  // runtimes instead of opening 6 concurrent TLS connections to Supabase pooler.
  const rows = await database
    .select({
      request: returnRequests,
      totalItems: sql<number>`COUNT(*) OVER()::int`,
      notesCount: notesCountSubquery(),
    })
    .from(returnRequests)
    .where(whereClause)
    .orderBy(primarySortExpr, desc(returnRequests.createdAt), desc(returnRequests.id))
    .limit(query.pageSize)
    .offset(offset);

  let totalItems = rows[0]?.totalItems ?? 0;
  // Window COUNT(*) OVER() yields no rows when requesting past the last page, so count separately then.
  if (rows.length === 0 && offset > 0) {
    const [countRow] = await database
      .select({ totalItems: sql<number>`COUNT(*)::int` })
      .from(returnRequests)
      .where(whereClause);
    totalItems = countRow?.totalItems ?? 0;
  }

  const summaryRows = await database
    .select({
      total: sql<number>`COUNT(*)::int`,
      open: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.status} = 'Open')::int`,
      inReview: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.status} = 'In Review')::int`,
      approved: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.status} = 'Approved')::int`,
      rejected: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.status} = 'Rejected')::int`,
      completed: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.status} = 'Completed')::int`,
      totalRefundCents: sql<number>`COALESCE(SUM(${returnRequests.refundAmountCents}) FILTER (WHERE ${returnRequests.status} IN ('Approved', 'Completed') AND ${returnRequests.resolution} = 'Refund'), 0)::int`,
      avgDecisionHours: sql<number | null>`ROUND(AVG(EXTRACT(EPOCH FROM (${returnRequests.decidedAt} - ${returnRequests.createdAt})) / 3600) FILTER (WHERE ${returnRequests.decidedAt} IS NOT NULL)::numeric, 1)::float`,
      damaged: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.reason} = 'Damaged')::int`,
      wrongItem: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.reason} = 'Wrong Item')::int`,
      sizeIssue: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.reason} = 'Size Issue')::int`,
      notAsDescribed: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.reason} = 'Not As Described')::int`,
      changedMind: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.reason} = 'Changed Mind')::int`,
      damagedRefundCents: sql<number>`COALESCE(SUM(${returnRequests.refundAmountCents}) FILTER (WHERE ${returnRequests.reason} = 'Damaged' AND ${returnRequests.status} IN ('Approved', 'Completed') AND ${returnRequests.resolution} = 'Refund'), 0)::int`,
      wrongItemRefundCents: sql<number>`COALESCE(SUM(${returnRequests.refundAmountCents}) FILTER (WHERE ${returnRequests.reason} = 'Wrong Item' AND ${returnRequests.status} IN ('Approved', 'Completed') AND ${returnRequests.resolution} = 'Refund'), 0)::int`,
      sizeIssueRefundCents: sql<number>`COALESCE(SUM(${returnRequests.refundAmountCents}) FILTER (WHERE ${returnRequests.reason} = 'Size Issue' AND ${returnRequests.status} IN ('Approved', 'Completed') AND ${returnRequests.resolution} = 'Refund'), 0)::int`,
      notAsDescribedRefundCents: sql<number>`COALESCE(SUM(${returnRequests.refundAmountCents}) FILTER (WHERE ${returnRequests.reason} = 'Not As Described' AND ${returnRequests.status} IN ('Approved', 'Completed') AND ${returnRequests.resolution} = 'Refund'), 0)::int`,
      changedMindRefundCents: sql<number>`COALESCE(SUM(${returnRequests.refundAmountCents}) FILTER (WHERE ${returnRequests.reason} = 'Changed Mind' AND ${returnRequests.status} IN ('Approved', 'Completed') AND ${returnRequests.resolution} = 'Refund'), 0)::int`,
      refundCount: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.resolution} = 'Refund')::int`,
      replacementCount: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.resolution} = 'Replacement')::int`,
      storeCreditCount: sql<number>`COUNT(*) FILTER (WHERE ${returnRequests.resolution} = 'Store Credit')::int`,
    })
    .from(returnRequests)
    .where(isNull(returnRequests.removedAt));

  const dailyRows = await database.execute<{
    day: string;
    total: number;
    approved: number;
  }>(sql`
    WITH days AS (
      SELECT generate_series(
        DATE_TRUNC('day', NOW() - INTERVAL '13 days'),
        DATE_TRUNC('day', NOW()),
        INTERVAL '1 day'
      ) AS day
    )
    SELECT
      TO_CHAR(days.day, 'YYYY-MM-DD') AS day,
      COUNT(r.id)::int AS total,
      COUNT(r.id) FILTER (WHERE r.status IN ('Approved', 'Completed'))::int AS approved
    FROM days
    LEFT JOIN return_requests r
      ON r.removed_at IS NULL
      AND DATE_TRUNC('day', r.created_at) = days.day
    GROUP BY days.day
    ORDER BY days.day ASC
  `);

  const recentEventRows = await database
    .select({
      id: returnEvents.id,
      requestId: returnEvents.requestId,
      reference: returnRequests.reference,
      customerName: returnRequests.customerName,
      eventType: returnEvents.eventType,
      actorName: returnEvents.actorName,
      summary: returnEvents.summary,
      createdAt: returnEvents.createdAt,
    })
    .from(returnEvents)
    .innerJoin(returnRequests, eq(returnEvents.requestId, returnRequests.id))
    .where(isNull(returnRequests.removedAt))
    .orderBy(desc(returnEvents.createdAt), desc(returnEvents.id))
    .limit(6);

  const totalPages = Math.max(1, Math.ceil(totalItems / query.pageSize));
  const rawSummary = summaryRows[0];

  const decidedTotal = rawSummary
    ? rawSummary.approved + rawSummary.completed + rawSummary.rejected
    : 0;
  const approvalRatePct =
    decidedTotal > 0 && rawSummary
      ? Math.round(
          ((rawSummary.approved + rawSummary.completed) / decidedTotal) * 100
        )
      : 0;

  const dailyVolume: DailyVolumePoint[] = (dailyRows.rows ?? []).map((row) => {
    const dt = new Date(`${row.day}T00:00:00Z`);
    const label = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
    return {
      date: row.day,
      label,
      total: Number(row.total ?? 0),
      approved: Number(row.approved ?? 0),
    };
  });

  const refundByReason: ReasonMetric[] = rawSummary
    ? [
        {
          reason: 'Damaged',
          count: rawSummary.damaged,
          refundCents: rawSummary.damagedRefundCents,
        },
        {
          reason: 'Wrong Item',
          count: rawSummary.wrongItem,
          refundCents: rawSummary.wrongItemRefundCents,
        },
        {
          reason: 'Size Issue',
          count: rawSummary.sizeIssue,
          refundCents: rawSummary.sizeIssueRefundCents,
        },
        {
          reason: 'Not As Described',
          count: rawSummary.notAsDescribed,
          refundCents: rawSummary.notAsDescribedRefundCents,
        },
        {
          reason: 'Changed Mind',
          count: rawSummary.changedMind,
          refundCents: rawSummary.changedMindRefundCents,
        },
      ]
    : [
        { reason: 'Damaged', count: 0, refundCents: 0 },
        { reason: 'Wrong Item', count: 0, refundCents: 0 },
        { reason: 'Size Issue', count: 0, refundCents: 0 },
        { reason: 'Not As Described', count: 0, refundCents: 0 },
        { reason: 'Changed Mind', count: 0, refundCents: 0 },
      ];

  const recentActivity: RecentActivityItem[] = recentEventRows.map((ev) => ({
    id: ev.id,
    requestId: ev.requestId,
    reference: ev.reference,
    customerName: ev.customerName,
    eventType: ev.eventType,
    actorName: ev.actorName,
    summary: ev.summary,
    createdAt: ev.createdAt.toISOString(),
  }));

  const counts: DeskCountsDto = rawSummary
    ? {
        total: rawSummary.total,
        open: rawSummary.open,
        inReview: rawSummary.inReview,
        approved: rawSummary.approved,
        rejected: rawSummary.rejected,
        completed: rawSummary.completed,
        totalRefundCents: rawSummary.totalRefundCents,
        avgDecisionHours: rawSummary.avgDecisionHours,
        approvalRatePct,
        reasons: {
          damaged: rawSummary.damaged,
          wrongItem: rawSummary.wrongItem,
          sizeIssue: rawSummary.sizeIssue,
          notAsDescribed: rawSummary.notAsDescribed,
          changedMind: rawSummary.changedMind,
        },
        resolutions: {
          refund: rawSummary.refundCount,
          replacement: rawSummary.replacementCount,
          storeCredit: rawSummary.storeCreditCount,
        },
        dailyVolume,
        refundByReason,
        recentActivity,
      }
    : {
        total: 0,
        open: 0,
        inReview: 0,
        approved: 0,
        rejected: 0,
        completed: 0,
        totalRefundCents: 0,
        avgDecisionHours: null,
        approvalRatePct: 0,
        reasons: {
          damaged: 0,
          wrongItem: 0,
          sizeIssue: 0,
          notAsDescribed: 0,
          changedMind: 0,
        },
        resolutions: {
          refund: 0,
          replacement: 0,
          storeCredit: 0,
        },
        dailyVolume,
        refundByReason,
        recentActivity,
      };

  return {
    items: rows.map((r) => serializeSummary(r.request, r.notesCount)),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages,
    },
    counts,
  };
}

export async function exportReturnRequestsForCsv(
  query: Pick<
    ListRequestsQuery,
    'search' | 'statuses' | 'reasons' | 'sortBy' | 'sortOrder'
  >,
  database: AppDatabase = getDb()
): Promise<ReturnRequestSummaryDto[]> {
  const whereClause = buildListWhereClause(query);
  const primarySortExpr = buildPrimarySortExpr(query.sortBy, query.sortOrder);

  const rows = await database
    .select({
      request: returnRequests,
      notesCount: notesCountSubquery(),
    })
    .from(returnRequests)
    .where(whereClause)
    .orderBy(primarySortExpr, desc(returnRequests.createdAt), desc(returnRequests.id))
    .limit(5000);

  return rows.map((r) => serializeSummary(r.request, r.notesCount));
}

export async function getReturnRequestById(
  id: string,
  database: AppDatabase = getDb()
): Promise<ReturnRequestDetailDto> {
  const detail = await fetchDetailInTx(database, id);
  if (!detail) {
    throw new DomainRuleError(404, 'REQUEST_NOT_FOUND', 'Return request not found.');
  }
  return detail;
}

/**
 * Creates an `Open` request in PostgreSQL and appends the initial `created` audit event.
 */
export async function createReturnRequest(
  input: CreateRequestInput,
  actorName = 'Support Agent',
  database: AppDatabase = getDb()
): Promise<ReturnRequestDetailDto> {
  return database.transaction(async (tx) => {
    await assertNoDuplicateLiveRequest(tx, input.orderNumber, input.itemName);

    const [created] = await tx
      .insert(returnRequests)
      .values({
        customerName: input.customerName,
        customerEmail: input.customerEmail,
        customerPhone: input.customerPhone ?? null,
        orderNumber: input.orderNumber,
        itemName: input.itemName,
        itemSku: input.itemSku ?? null,
        quantity: input.quantity,
        reason: input.reason,
        issueDescription: input.issueDescription ?? null,
        status: 'Open',
      })
      .returning();

    await tx.insert(returnEvents).values({
      requestId: created.id,
      eventType: 'created',
      fromStatus: null,
      toStatus: 'Open',
      actorName,
      summary: `Return request ${created.reference} opened for ${created.itemName} (×${created.quantity}) on ${created.orderNumber}.`,
      metadata: {
        reason: created.reason,
        orderNumber: created.orderNumber,
        itemName: created.itemName,
        quantity: created.quantity,
      },
    });

    const detail = await fetchDetailInTx(tx, created.id);
    if (!detail) {
      throw new Error('Created return request could not be reloaded.');
    }
    return detail;
  });
}

/**
 * Edits customer/item fields under a `FOR UPDATE` row lock to serialize Rule 3 and Rule 4 checks.
 */
export async function updateReturnRequest(
  id: string,
  input: UpdateRequestInput,
  actorName = 'Support Agent',
  database: AppDatabase = getDb()
): Promise<ReturnRequestDetailDto> {
  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(returnRequests)
      .where(and(eq(returnRequests.id, id), isNull(returnRequests.removedAt)))
      .for('update');

    if (!existing) {
      throw new DomainRuleError(404, 'REQUEST_NOT_FOUND', 'Return request not found.');
    }

    if (!canEditDetails(existing.status)) {
      throw new DomainRuleError(
        409,
        'REQUEST_LOCKED',
        `Request ${existing.reference} is '${existing.status}' and its customer and item details are locked. Notes can still be added.`,
        {
          currentStatus: existing.status,
          reference: existing.reference,
        }
      );
    }

    const nextOrderNumber = input.orderNumber ?? existing.orderNumber;
    const nextItemName = input.itemName ?? existing.itemName;

    if (
      nextOrderNumber.trim().toLowerCase() !== existing.orderNumber.trim().toLowerCase() ||
      nextItemName.trim().toLowerCase() !== existing.itemName.trim().toLowerCase()
    ) {
      await assertNoDuplicateLiveRequest(tx, nextOrderNumber, nextItemName, id);
    }

    const patch: Partial<typeof returnRequests.$inferInsert> = {
      updatedAt: new Date(),
    };
    const changedFields: string[] = [];

    const applyField = <K extends keyof UpdateRequestInput>(
      key: K,
      existingVal: unknown
    ) => {
      if (input[key] !== undefined && input[key] !== existingVal) {
        (patch as Record<string, unknown>)[key] = input[key];
        changedFields.push(key);
      }
    };

    applyField('customerName', existing.customerName);
    applyField('customerEmail', existing.customerEmail);
    applyField('customerPhone', existing.customerPhone);
    applyField('orderNumber', existing.orderNumber);
    applyField('itemName', existing.itemName);
    applyField('itemSku', existing.itemSku);
    applyField('quantity', existing.quantity);
    applyField('reason', existing.reason);
    applyField('issueDescription', existing.issueDescription);

    if (changedFields.length > 0) {
      await tx
        .update(returnRequests)
        .set(patch)
        .where(eq(returnRequests.id, id));

      await tx.insert(returnEvents).values({
        requestId: id,
        eventType: 'details_updated',
        fromStatus: existing.status,
        toStatus: existing.status,
        actorName,
        summary: `Updated ${changedFields.join(', ')}.`,
        metadata: { changedFields },
      });
    }

    const detail = await fetchDetailInTx(tx, id);
    if (!detail) {
      throw new DomainRuleError(404, 'REQUEST_NOT_FOUND', 'Return request not found.');
    }
    return detail;
  });
}

/**
 * Transitions a request under a `FOR UPDATE` row lock so concurrent agents cannot double-approve or double-complete.
 */
export async function transitionReturnRequest(
  id: string,
  input: TransitionRequestInput,
  database: AppDatabase = getDb()
): Promise<ReturnRequestDetailDto> {
  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(returnRequests)
      .where(and(eq(returnRequests.id, id), isNull(returnRequests.removedAt)))
      .for('update');

    if (!existing) {
      throw new DomainRuleError(404, 'REQUEST_NOT_FOUND', 'Return request not found.');
    }

    const { resolution, refundAmountCents } = validateTransition(
      existing.status,
      input
    );

    const now = new Date();
    const actor = input.actorName ?? 'Support Agent';

    const updateSet: Partial<typeof returnRequests.$inferInsert> = {
      status: input.toStatus,
      updatedAt: now,
    };

    if (input.toStatus === 'Approved') {
      updateSet.resolution = resolution;
      updateSet.refundAmountCents = refundAmountCents;
      updateSet.decidedAt = now;
    } else if (input.toStatus === 'Rejected') {
      updateSet.decidedAt = now;
    } else if (input.toStatus === 'Completed') {
      updateSet.completedAt = now;
    }

    await tx
      .update(returnRequests)
      .set(updateSet)
      .where(eq(returnRequests.id, id));

    let summary = `Moved status from ${existing.status} to ${input.toStatus}.`;
    if (input.toStatus === 'Approved' && resolution) {
      summary =
        resolution === 'Refund' && refundAmountCents !== null
          ? `Approved with Refund of $${(refundAmountCents / 100).toFixed(2)}.`
          : `Approved with ${resolution}.`;
    }

    await tx.insert(returnEvents).values({
      requestId: id,
      eventType: 'status_changed',
      fromStatus: existing.status,
      toStatus: input.toStatus,
      actorName: actor,
      summary,
      metadata:
        input.toStatus === 'Approved'
          ? { resolution, refundAmountCents }
          : null,
    });

    if (input.note) {
      await tx.insert(returnNotes).values({
        requestId: id,
        authorName: actor,
        body: input.note,
      });

      await tx.insert(returnEvents).values({
        requestId: id,
        eventType: 'note_added',
        fromStatus: input.toStatus,
        toStatus: input.toStatus,
        actorName: actor,
        summary: `Added note while moving to ${input.toStatus}.`,
        metadata: null,
      });
    }

    const detail = await fetchDetailInTx(tx, id);
    if (!detail) {
      throw new DomainRuleError(404, 'REQUEST_NOT_FOUND', 'Return request not found.');
    }
    return detail;
  });
}

/**
 * Appends an internal agent note at any non-removed stage without disturbing locked fields.
 */
export async function addReturnNote(
  id: string,
  input: CreateNoteInput,
  database: AppDatabase = getDb()
): Promise<{ note: ReturnNoteDto; request: ReturnRequestDetailDto }> {
  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: returnRequests.id,
        status: returnRequests.status,
        reference: returnRequests.reference,
      })
      .from(returnRequests)
      .where(and(eq(returnRequests.id, id), isNull(returnRequests.removedAt)))
      .limit(1);

    if (!existing) {
      throw new DomainRuleError(404, 'REQUEST_NOT_FOUND', 'Return request not found.');
    }

    const author = input.authorName ?? 'Support Agent';

    const [createdNote] = await tx
      .insert(returnNotes)
      .values({
        requestId: id,
        authorName: author,
        body: input.body,
      })
      .returning();

    await tx
      .update(returnRequests)
      .set({ updatedAt: new Date() })
      .where(eq(returnRequests.id, id));

    await tx.insert(returnEvents).values({
      requestId: id,
      eventType: 'note_added',
      fromStatus: existing.status,
      toStatus: existing.status,
      actorName: author,
      summary: `Note added by ${author}.`,
      metadata: { noteId: createdNote.id },
    });

    const detail = await fetchDetailInTx(tx, id);
    if (!detail) {
      throw new DomainRuleError(404, 'REQUEST_NOT_FOUND', 'Return request not found.');
    }

    return {
      note: serializeNote(createdNote),
      request: detail,
    };
  });
}

/**
 * Soft-removes an `Open` or `Rejected` request under a row lock while preserving audit records.
 */
export async function removeReturnRequest(
  id: string,
  actorName = 'Support Agent',
  database: AppDatabase = getDb()
): Promise<{ removed: true; id: string; reference: string; status: ReturnStatus }> {
  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(returnRequests)
      .where(and(eq(returnRequests.id, id), isNull(returnRequests.removedAt)))
      .for('update');

    if (!existing) {
      throw new DomainRuleError(404, 'REQUEST_NOT_FOUND', 'Return request not found.');
    }

    if (!canRemoveRequest(existing.status)) {
      throw new DomainRuleError(
        409,
        'REMOVAL_NOT_ALLOWED',
        `Cannot remove request ${existing.reference} while status is '${existing.status}'. Only Open or Rejected requests may be taken off the desk.`,
        {
          currentStatus: existing.status,
          removableStatuses: ['Open', 'Rejected'],
        }
      );
    }

    const now = new Date();
    await tx
      .update(returnRequests)
      .set({
        removedAt: now,
        updatedAt: now,
      })
      .where(eq(returnRequests.id, id));

    await tx.insert(returnEvents).values({
      requestId: id,
      eventType: 'removed',
      fromStatus: existing.status,
      toStatus: existing.status,
      actorName,
      summary: `Request ${existing.reference} taken off the desk (soft removed from status ${existing.status}).`,
      metadata: null,
    });

    return {
      removed: true,
      id: existing.id,
      reference: existing.reference,
      status: existing.status,
    };
  });
}
