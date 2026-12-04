import { sql } from 'drizzle-orm';
import {
  pgTable,
  pgEnum,
  pgSequence,
  uuid,
  varchar,
  integer,
  text,
  timestamp,
  jsonb,
  check,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import {
  RETURN_STATUSES,
  RETURN_REASONS,
  RETURN_RESOLUTIONS,
  RETURN_EVENT_TYPES,
} from '@/lib/domain/returns';

export const returnStatusEnum = pgEnum('return_status', RETURN_STATUSES);
export const returnReasonEnum = pgEnum('return_reason', RETURN_REASONS);
export const returnResolutionEnum = pgEnum('return_resolution', RETURN_RESOLUTIONS);
export const returnEventTypeEnum = pgEnum('return_event_type', RETURN_EVENT_TYPES);

/**
 * Sequence for generating human-readable unique references (e.g. RET-1001).
 * Kept in PostgreSQL rather than application code so concurrent inserts never collide.
 */
export const returnRequestRefSeq = pgSequence('return_request_ref_seq', {
  startWith: 1001,
  increment: 1,
});

export const returnRequests = pgTable(
  'return_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reference: varchar('reference', { length: 32 })
      .notNull()
      .unique()
      .default(sql`'RET-' || nextval('return_request_ref_seq')::text`),
    customerName: varchar('customer_name', { length: 120 }).notNull(),
    customerEmail: varchar('customer_email', { length: 160 }).notNull(),
    customerPhone: varchar('customer_phone', { length: 40 }),
    orderNumber: varchar('order_number', { length: 60 }).notNull(),
    itemName: varchar('item_name', { length: 160 }).notNull(),
    itemSku: varchar('item_sku', { length: 60 }),
    quantity: integer('quantity').notNull(),
    reason: returnReasonEnum('reason').notNull(),
    issueDescription: text('issue_description'),
    status: returnStatusEnum('status').notNull().default('Open'),
    resolution: returnResolutionEnum('resolution'),
    refundAmountCents: integer('refund_amount_cents'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check('chk_quantity_positive', sql`${table.quantity} >= 1`),
    // Mirrors Rule 2 inside PostgreSQL as a last line of defense against inconsistent writes.
    check(
      'chk_approval_resolution_consistency',
      sql`(
        (${table.status} IN ('Open', 'In Review', 'Rejected') AND ${table.resolution} IS NULL AND ${table.refundAmountCents} IS NULL)
        OR
        (${table.status} IN ('Approved', 'Completed') AND (
          (${table.resolution} = 'Refund' AND ${table.refundAmountCents} IS NOT NULL AND ${table.refundAmountCents} > 0)
          OR
          (${table.resolution} IN ('Replacement', 'Store Credit') AND ${table.refundAmountCents} IS NULL)
        ))
      )`
    ),
    // Enforces Rule 3 under concurrent requests while allowing new tickets once finalized or removed.
    uniqueIndex('uq_live_request_order_item')
      .on(sql`LOWER(TRIM(${table.orderNumber}))`, sql`LOWER(TRIM(${table.itemName}))`)
      .where(
        sql`${table.status} IN ('Open', 'In Review', 'Approved') AND ${table.removedAt} IS NULL`
      ),
    index('idx_requests_active_status_created')
      .on(table.status, table.createdAt)
      .where(sql`${table.removedAt} IS NULL`),
    index('idx_requests_active_reason')
      .on(table.reason)
      .where(sql`${table.removedAt} IS NULL`),
    index('idx_requests_active_order')
      .on(table.orderNumber)
      .where(sql`${table.removedAt} IS NULL`),
  ]
);

/**
 * Append-only internal agent notes.
 * `onDelete: 'restrict'` blocks destructive request deletion from wiping note history.
 */
export const returnNotes = pgTable(
  'return_notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => returnRequests.id, { onDelete: 'restrict' }),
    authorName: varchar('author_name', { length: 80 })
      .notNull()
      .default('Support Agent'),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_notes_request_created').on(table.requestId, table.createdAt)]
);

export const returnEvents = pgTable(
  'return_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => returnRequests.id, { onDelete: 'restrict' }),
    eventType: returnEventTypeEnum('event_type').notNull(),
    fromStatus: returnStatusEnum('from_status'),
    toStatus: returnStatusEnum('to_status'),
    actorName: varchar('actor_name', { length: 80 })
      .notNull()
      .default('Support Agent'),
    summary: text('summary').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_events_request_created').on(table.requestId, table.createdAt)]
);

export type ReturnRequestRow = typeof returnRequests.$inferSelect;
export type NewReturnRequestRow = typeof returnRequests.$inferInsert;
export type ReturnNoteRow = typeof returnNotes.$inferSelect;
export type ReturnEventRow = typeof returnEvents.$inferSelect;
