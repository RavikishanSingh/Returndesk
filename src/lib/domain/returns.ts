import { z } from 'zod';

export const RETURN_STATUSES = [
  'Open',
  'In Review',
  'Approved',
  'Rejected',
  'Completed',
] as const;

export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const RETURN_REASONS = [
  'Damaged',
  'Wrong Item',
  'Size Issue',
  'Not As Described',
  'Changed Mind',
] as const;

export type ReturnReason = (typeof RETURN_REASONS)[number];

export const RETURN_RESOLUTIONS = [
  'Refund',
  'Replacement',
  'Store Credit',
] as const;

export type ReturnResolution = (typeof RETURN_RESOLUTIONS)[number];

export const RETURN_EVENT_TYPES = [
  'created',
  'status_changed',
  'details_updated',
  'note_added',
  'removed',
] as const;

export type ReturnEventType = (typeof RETURN_EVENT_TYPES)[number];

export const SORTABLE_FIELDS = [
  'createdAt',
  'updatedAt',
  'reference',
  'status',
  'customerName',
  'refundAmount',
] as const;

export type SortField = (typeof SORTABLE_FIELDS)[number];

export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/**
 * Rule 1: Fixed lifecycle state machine.
 * Rejected and Completed are terminal states.
 */
export const ALLOWED_TRANSITIONS: Record<ReturnStatus, readonly ReturnStatus[]> = {
  Open: ['In Review'],
  'In Review': ['Approved', 'Rejected'],
  Approved: ['Completed'],
  Rejected: [],
  Completed: [],
};

export const LIVE_STATUSES: readonly ReturnStatus[] = [
  'Open',
  'In Review',
  'Approved',
];

export const DECIDED_STATUSES: readonly ReturnStatus[] = [
  'Approved',
  'Rejected',
  'Completed',
];

export const REMOVABLE_STATUSES: readonly ReturnStatus[] = ['Open', 'Rejected'];

export function getAllowedTransitions(status: ReturnStatus): readonly ReturnStatus[] {
  return ALLOWED_TRANSITIONS[status];
}

export function canTransition(from: ReturnStatus, to: ReturnStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * Rule 4: Requests are editable only before reaching Approved, Rejected, or Completed.
 */
export function canEditDetails(status: ReturnStatus): boolean {
  return status === 'Open' || status === 'In Review';
}

/**
 * Rule 5: Only Open or Rejected requests may be taken off the desk.
 */
export function canRemoveRequest(status: ReturnStatus): boolean {
  return status === 'Open' || status === 'Rejected';
}

export function isLiveStatus(status: ReturnStatus): boolean {
  return LIVE_STATUSES.includes(status);
}

export function isFinalStatus(status: ReturnStatus): boolean {
  return status === 'Rejected' || status === 'Completed';
}

export function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeOptionalText(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * Converts decimal USD input to integer cents while rejecting >2 decimal places
 * so IEEE-754 float drift never leaks into persisted refund totals.
 */
export function dollarsToCents(amount: number): number | null {
  if (!Number.isFinite(amount)) return null;
  const scaled = amount * 100;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-6) {
    return null;
  }
  return rounded;
}

export function centsToDollars(cents: number | null): number | null {
  if (cents === null || cents === undefined) return null;
  return Number((cents / 100).toFixed(2));
}

export function formatCurrency(cents: number | null): string {
  if (cents === null || cents === undefined) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(cents / 100);
}

const phoneSchema = z
  .string()
  .trim()
  .max(40, 'Phone number must be at most 40 characters.')
  .refine(
    (val) => {
      if (val === '') return true;
      const digits = val.replace(/\D/g, '');
      return digits.length >= 7 && /^[+\d\s().-]+$/.test(val);
    },
    { message: 'Phone number must contain at least 7 digits and valid phone characters.' }
  )
  .transform((val) => (val === '' ? null : val));

const optionalShortText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters.`)
    .transform((val) => (val === '' ? null : val));

export const createRequestSchema = z.object({
  customerName: z
    .string({ error: 'Customer name is required.' })
    .trim()
    .transform(collapseSpaces)
    .refine((val) => val.length >= 2 && val.length <= 120, {
      message: 'Customer name must be between 2 and 120 characters.',
    }),
  customerEmail: z
    .string({ error: 'Customer email is required.' })
    .trim()
    .toLowerCase()
    .email('Please provide a valid customer email address.')
    .max(160, 'Customer email must be at most 160 characters.'),
  customerPhone: phoneSchema.nullable().optional(),
  orderNumber: z
    .string({ error: 'Order number is required.' })
    .trim()
    .transform(collapseSpaces)
    .refine((val) => val.length >= 2 && val.length <= 60, {
      message: 'Order number must be between 2 and 60 characters.',
    }),
  itemName: z
    .string({ error: 'Item name is required.' })
    .trim()
    .transform(collapseSpaces)
    .refine((val) => val.length >= 2 && val.length <= 160, {
      message: 'Item name must be between 2 and 160 characters.',
    }),
  itemSku: optionalShortText(60, 'Item SKU').nullable().optional(),
  quantity: z
    .number({ error: 'Quantity must be a whole number.' })
    .int('Quantity must be a whole number.')
    .min(1, 'Quantity must be at least 1 unit.')
    .max(1000, 'Quantity cannot exceed 1000 units.'),
  reason: z.enum(RETURN_REASONS, {
    error: `Reason must be one of: ${RETURN_REASONS.join(', ')}.`,
  }),
  issueDescription: optionalShortText(2000, 'Issue description').nullable().optional(),
});

export type CreateRequestInput = z.infer<typeof createRequestSchema>;

export const EDITABLE_REQUEST_FIELDS = [
  'customerName',
  'customerEmail',
  'customerPhone',
  'orderNumber',
  'itemName',
  'itemSku',
  'quantity',
  'reason',
  'issueDescription',
] as const;

// Rejected in PATCH handlers so lifecycle transitions and archival stay strictly on dedicated endpoints.
export const FORBIDDEN_EDIT_FIELDS = [
  'status',
  'resolution',
  'refundAmount',
  'refundAmountCents',
  'reference',
  'removedAt',
  'decidedAt',
  'completedAt',
  'id',
] as const;

export const updateRequestSchema = z
  .object({
    customerName: createRequestSchema.shape.customerName.optional(),
    customerEmail: createRequestSchema.shape.customerEmail.optional(),
    customerPhone: phoneSchema.nullable().optional(),
    orderNumber: createRequestSchema.shape.orderNumber.optional(),
    itemName: createRequestSchema.shape.itemName.optional(),
    itemSku: optionalShortText(60, 'Item SKU').nullable().optional(),
    quantity: createRequestSchema.shape.quantity.optional(),
    reason: createRequestSchema.shape.reason.optional(),
    issueDescription: optionalShortText(2000, 'Issue description').nullable().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Provide at least one field to update.',
  });

export type UpdateRequestInput = z.infer<typeof updateRequestSchema>;

export const transitionRequestSchema = z.object({
  toStatus: z.enum(RETURN_STATUSES, {
    error: `Status must be one of: ${RETURN_STATUSES.join(', ')}.`,
  }),
  resolution: z
    .enum(RETURN_RESOLUTIONS, {
      error: `Resolution must be one of: ${RETURN_RESOLUTIONS.join(', ')}.`,
    })
    .nullable()
    .optional(),
  refundAmount: z
    .number({ error: 'Refund amount must be a valid number.' })
    .finite('Refund amount must be a finite number.')
    .nullable()
    .optional(),
  note: z
    .string()
    .trim()
    .max(2000, 'Note must be at most 2000 characters.')
    .transform((val) => (val === '' ? undefined : val))
    .optional(),
  actorName: z
    .string()
    .trim()
    .min(2, 'Agent name must be at least 2 characters.')
    .max(80, 'Agent name must be at most 80 characters.')
    .optional(),
});

export type TransitionRequestInput = z.infer<typeof transitionRequestSchema>;

export const createNoteSchema = z.object({
  authorName: z
    .string()
    .trim()
    .min(2, 'Author name must be at least 2 characters.')
    .max(80, 'Author name must be at most 80 characters.')
    .optional(),
  body: z
    .string({ error: 'Note text is required.' })
    .trim()
    .min(1, 'Note cannot be empty.')
    .max(2000, 'Note must be at most 2000 characters.'),
});

export type CreateNoteInput = z.infer<typeof createNoteSchema>;

export interface ListRequestsQuery {
  search?: string;
  statuses: ReturnStatus[];
  reasons: ReturnReason[];
  sortBy: SortField;
  sortOrder: SortOrder;
  page: number;
  pageSize: number;
}

/**
 * Parses comma-separated enum filters cleanly, failing with 400 if any unknown tag is passed.
 */
export function parseCsvEnumParam<T extends readonly string[]>(
  raw: string | null,
  allowed: T,
  paramName: string
): T[number][] {
  if (!raw || raw.trim() === '') return [];
  const items = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const invalid = items.filter((item) => !allowed.includes(item));
  if (invalid.length > 0) {
    throw new DomainRuleError(
      400,
      'INVALID_QUERY_PARAM',
      `Invalid ${paramName} filter value(s): ${invalid.join(', ')}. Allowed values: ${allowed.join(', ')}.`,
      { param: paramName, invalidValues: invalid, allowedValues: allowed }
    );
  }
  return Array.from(new Set(items)) as T[number][];
}

export const listQueryParamsSchema = z.object({
  search: z
    .string()
    .trim()
    .max(120, 'Search term must be at most 120 characters.')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  sortBy: z.enum(SORTABLE_FIELDS).default('createdAt'),
  sortOrder: z.enum(SORT_ORDERS).default('desc'),
  page: z.coerce.number().int().min(1, 'Page must be at least 1.').default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1, 'Page size must be at least 1.')
    .max(50, 'Page size cannot exceed 50.')
    .default(10),
});

export type ApiErrorCode =
  | 'INVALID_JSON'
  | 'VALIDATION_ERROR'
  | 'INVALID_QUERY_PARAM'
  | 'INVALID_REQUEST_ID'
  | 'REQUEST_NOT_FOUND'
  | 'DUPLICATE_LIVE_REQUEST'
  | 'INVALID_STATUS_TRANSITION'
  | 'RESOLUTION_REQUIRED'
  | 'REFUND_AMOUNT_REQUIRED'
  | 'REFUND_AMOUNT_FORBIDDEN'
  | 'RESOLUTION_ONLY_FOR_APPROVAL'
  | 'REQUEST_LOCKED'
  | 'LIFECYCLE_FIELD_NOT_EDITABLE'
  | 'REMOVAL_NOT_ALLOWED'
  | 'INTERNAL_ERROR';

export class DomainRuleError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'DomainRuleError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Validates Rules 1 & 2 for a state transition and computes the resulting refundAmountCents.
 */
export function validateTransition(
  currentStatus: ReturnStatus,
  input: TransitionRequestInput
): {
  resolution: ReturnResolution | null;
  refundAmountCents: number | null;
} {
  if (!canTransition(currentStatus, input.toStatus)) {
    const allowed = getAllowedTransitions(currentStatus);
    const allowedText =
      allowed.length > 0
        ? `Allowed next status: ${allowed.join(' or ')}.`
        : `${currentStatus} is a final status and cannot transition further.`;
    throw new DomainRuleError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Cannot transition request from '${currentStatus}' to '${input.toStatus}'. ${allowedText}`,
      {
        currentStatus,
        requestedStatus: input.toStatus,
        allowedTransitions: [...allowed],
      }
    );
  }

  if (input.toStatus === 'Approved') {
    if (!input.resolution) {
      throw new DomainRuleError(
        422,
        'RESOLUTION_REQUIRED',
        'A resolution of Refund, Replacement, or Store Credit is required to approve a request.',
        { allowedResolutions: [...RETURN_RESOLUTIONS] }
      );
    }

    if (input.resolution === 'Refund') {
      if (input.refundAmount === undefined || input.refundAmount === null) {
        throw new DomainRuleError(
          422,
          'REFUND_AMOUNT_REQUIRED',
          'A refund amount greater than zero is required when resolution is Refund.'
        );
      }
      if (input.refundAmount <= 0 || input.refundAmount > 1_000_000) {
        throw new DomainRuleError(
          422,
          'REFUND_AMOUNT_REQUIRED',
          'Refund amount must be greater than 0 and at most 1,000,000.',
          { refundAmount: input.refundAmount }
        );
      }
      const cents = dollarsToCents(input.refundAmount);
      if (cents === null || cents <= 0) {
        throw new DomainRuleError(
          422,
          'REFUND_AMOUNT_REQUIRED',
          'Refund amount must be greater than 0 with at most 2 decimal places.',
          { refundAmount: input.refundAmount }
        );
      }
      return { resolution: 'Refund', refundAmountCents: cents };
    }

    // Replacement or Store Credit: no refund amount may be recorded
    if (input.refundAmount !== undefined && input.refundAmount !== null) {
      throw new DomainRuleError(
        422,
        'REFUND_AMOUNT_FORBIDDEN',
        `A refund amount cannot be recorded when resolution is '${input.resolution}'.`,
        { resolution: input.resolution, refundAmount: input.refundAmount }
      );
    }

    return { resolution: input.resolution, refundAmountCents: null };
  }

  // Non-approval transitions cannot specify a resolution or refund amount
  if (
    (input.resolution !== undefined && input.resolution !== null) ||
    (input.refundAmount !== undefined && input.refundAmount !== null)
  ) {
    throw new DomainRuleError(
      422,
      'RESOLUTION_ONLY_FOR_APPROVAL',
      `Resolution and refund amount may only be set when transitioning to 'Approved'.`
    );
  }

  return { resolution: null, refundAmountCents: null };
}
