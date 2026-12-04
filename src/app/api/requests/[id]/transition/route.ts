import { NextResponse } from 'next/server';
import {
  assertValidUuid,
  handleApiError,
  parseJsonBody,
} from '@/lib/api/errors';
import { transitionRequestSchema } from '@/lib/domain/returns';
import { transitionReturnRequest } from '@/lib/services/return-service';

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * Executes a validated status transition (Rule 1) and approval invariant check (Rule 2)
 * under a row lock inside PostgreSQL.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    assertValidUuid(id);
    const body = await parseJsonBody(request);
    const input = transitionRequestSchema.parse(body);
    const updated = await transitionReturnRequest(id, input);

    return NextResponse.json(
      { request: updated },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
