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

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request);

    if ('reference' in body && body.reference !== undefined && body.reference !== null) {
      throw new DomainRuleError(
        400,
        'VALIDATION_ERROR',
        'Request reference is system-generated and cannot be supplied by the client.'
      );
    }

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
