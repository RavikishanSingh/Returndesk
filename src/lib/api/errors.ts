import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { DomainRuleError } from '@/lib/domain/returns';

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>
): NextResponse<ApiErrorPayload> {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
    },
    { status }
  );
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertValidUuid(id: string): string {
  if (!UUID_REGEX.test(id)) {
    throw new DomainRuleError(
      400,
      'INVALID_REQUEST_ID',
      `Invalid return request ID format: '${id}'. Expected a UUID.`
    );
  }
  return id;
}

/**
 * Parses and validates that an incoming body is a non-array JSON object.
 */
export async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    throw new DomainRuleError(
      400,
      'INVALID_JSON',
      'Request body must be valid JSON.'
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new DomainRuleError(
      400,
      'INVALID_JSON',
      'Request body must be a JSON object.'
    );
  }
  return parsed as Record<string, unknown>;
}

function isPgErrorWithCode(err: unknown): err is { code: string; constraint?: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string'
  );
}

/**
 * Normalizes domain, Zod, and PostgreSQL driver errors into the standard JSON error envelope.
 * Inspects both top-level `err.code` and Drizzle-wrapped `err.cause.code`.
 */
export function handleApiError(err: unknown): NextResponse<ApiErrorPayload> {
  if (err instanceof DomainRuleError) {
    return errorResponse(err.status, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const path = issue.path.length > 0 ? issue.path.join('.') : '_root';
      if (!fieldErrors[path]) fieldErrors[path] = [];
      fieldErrors[path].push(issue.message);
    }
    const firstMessage = err.issues[0]?.message ?? 'Request validation failed.';
    return errorResponse(400, 'VALIDATION_ERROR', firstMessage, { fieldErrors });
  }

  // Map Postgres unique violation / check violation / transient pool errors
  const pgCode = isPgErrorWithCode(err)
    ? err.code
    : typeof err === 'object' &&
        err !== null &&
        'cause' in err &&
        isPgErrorWithCode((err as { cause: unknown }).cause)
      ? (err as { cause: { code: string } }).cause.code
      : undefined;

  if (pgCode === '23505') {
    return errorResponse(
      409,
      'DUPLICATE_LIVE_REQUEST',
      'A live return request already exists for this order and item.'
    );
  }
  if (pgCode === '23514') {
    return errorResponse(
      422,
      'VALIDATION_ERROR',
      'Request violates a database integrity rule.'
    );
  }
  if (
    pgCode === '53300' ||
    pgCode === '57P01' ||
    pgCode === 'ETIMEDOUT' ||
    pgCode === 'ECONNRESET'
  ) {
    return errorResponse(
      503,
      'DATABASE_BUSY',
      'Database connection temporarily busy or timed out. Please retry.'
    );
  }

  console.error('[ReturnDesk API Error]', err);
  return errorResponse(
    500,
    'INTERNAL_ERROR',
    'An unexpected server error occurred while processing your request.'
  );
}
