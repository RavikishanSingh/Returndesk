import { NextResponse } from 'next/server';
import { handleApiError, parseJsonBody } from '@/lib/api/errors';
import {
  createRequestSchema,
  DomainRuleError,
  listQueryParamsSchema,
  parseCsvEnumParam,
  RETURN_REASONS,
  RETURN_STATUSES,
} from '@/lib/domain/returns';
import {
  createReturnRequest,
  listReturnRequests,
} from '@/lib/services/return-service';

/**
 * Lists paginated active return requests together with SQL-computed desk counts and analytics.
 * Responds with `no-store` so agents never read stale queue totals after mutations.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    const statusParam = searchParams.getAll('status').join(',');
    const reasonParam = searchParams.getAll('reason').join(',');

    const statuses = parseCsvEnumParam(statusParam, RETURN_STATUSES, 'status');
    const reasons = parseCsvEnumParam(reasonParam, RETURN_REASONS, 'reason');

    const baseParams = listQueryParamsSchema.parse({
      search: searchParams.get('search') ?? undefined,
      sortBy: searchParams.get('sortBy') ?? undefined,
      sortOrder: searchParams.get('sortOrder') ?? undefined,
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
    });

    const result = await listReturnRequests({
      ...baseParams,
      statuses,
      reasons,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Raises a new return request strictly in `Open` status with a sequence-generated reference.
 */
export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request);

    // Reject forged references early instead of silently dropping them so API callers get explicit feedback.
    if ('reference' in body && body.reference !== undefined && body.reference !== null) {
      throw new DomainRuleError(
        400,
        'VALIDATION_ERROR',
        'Request reference is system-generated and cannot be supplied by the client.'
      );
    }

    // Rule 1 entry invariant: new requests always enter at `Open` and step through `/transition`.
    if ('status' in body && body.status !== undefined && body.status !== 'Open') {
      throw new DomainRuleError(
        422,
        'INVALID_STATUS_TRANSITION',
        "New return requests must start in 'Open' status."
      );
    }

    const input = createRequestSchema.parse(body);
    const created = await createReturnRequest(input);

    return NextResponse.json(
      { request: created },
      {
        status: 201,
        headers: {
          Location: `/api/requests/${created.id}`,
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
