import { NextResponse } from 'next/server';
import {
  assertValidUuid,
  errorResponse,
  handleApiError,
  parseJsonBody,
} from '@/lib/api/errors';
import { createNoteSchema } from '@/lib/domain/returns';
import { addReturnNote } from '@/lib/services/return-service';

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * Appends an internal support note to any active request (including decided tickets per Rule 4).
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    assertValidUuid(id);
    const body = await parseJsonBody(request);
    const input = createNoteSchema.parse(body);
    const result = await addReturnNote(id, input);

    return NextResponse.json(result, {
      status: 201,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Notes are strictly append-only; rejecting edit/delete verbs protects the audit record.
 */
function immutableNotesResponse() {
  return errorResponse(
    405,
    'NOTES_IMMUTABLE',
    'Notes are append-only and can never be edited or deleted once written.'
  );
}

export function PATCH() {
  return immutableNotesResponse();
}

export function PUT() {
  return immutableNotesResponse();
}

export function DELETE() {
  return immutableNotesResponse();
}
