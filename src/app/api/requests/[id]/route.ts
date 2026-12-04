import { NextResponse } from 'next/server';
import {
  assertValidUuid,
  handleApiError,
  parseJsonBody,
} from '@/lib/api/errors';
import {
  DomainRuleError,
  FORBIDDEN_EDIT_FIELDS,
  updateRequestSchema,
} from '@/lib/domain/returns';
import {
  getReturnRequestById,
  removeReturnRequest,
  updateReturnRequest,
} from '@/lib/services/return-service';

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * Fetches an active (non-removed) request along with chronological notes and audit timeline.
 */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    assertValidUuid(id);
    const detail = await getReturnRequestById(id);
    return NextResponse.json(
      { request: detail },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Updates editable customer/item fields while the ticket is `Open` or `In Review` (Rule 4).
 * Lifecycle fields are rejected explicitly so transitions and removals stay isolated on dedicated routes.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    assertValidUuid(id);
    const body = await parseJsonBody(request);

    const forbiddenPresent = FORBIDDEN_EDIT_FIELDS.filter(
      (field) => field in body && body[field] !== undefined
    );
    if (forbiddenPresent.length > 0) {
      throw new DomainRuleError(
        400,
        'LIFECYCLE_FIELD_NOT_EDITABLE',
        `Field(s) [${forbiddenPresent.join(', ')}] cannot be modified through edit. Use dedicated workflow endpoints for status transitions or removal.`,
        { forbiddenFields: forbiddenPresent }
      );
    }

    const input = updateRequestSchema.parse(body);
    const updated = await updateReturnRequest(id, input);

    return NextResponse.json(
      { request: updated },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Soft-removes (`removed_at = NOW()`) `Open` or `Rejected` tickets without deleting history (Rule 5).
 */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    assertValidUuid(id);
    const result = await removeReturnRequest(id);
    return NextResponse.json(result, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
