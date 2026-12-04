import type {
  CreateNoteInput,
  CreateRequestInput,
  ListRequestsQuery,
  TransitionRequestInput,
  UpdateRequestInput,
} from '@/lib/domain/returns';
import type {
  ListReturnRequestsResult,
  ReturnNoteDto,
  ReturnRequestDetailDto,
} from '@/lib/services/return-service';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
      cache: 'no-store',
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Could not reach the server. Please check your connection and try again.'
    );
  }

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errObj =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      payload.error &&
      typeof payload.error === 'object'
        ? (payload.error as {
            code?: string;
            message?: string;
            details?: Record<string, unknown>;
          })
        : null;

    throw new ApiClientError(
      response.status,
      errObj?.code ?? `HTTP_${response.status}`,
      errObj?.message ??
        `Server returned ${response.status} ${response.statusText || 'Error'}.`,
      errObj?.details
    );
  }

  return payload as T;
}

export function buildRequestsQueryString(query: Partial<ListRequestsQuery>): string {
  const params = new URLSearchParams();
  if (query.search && query.search.trim().length > 0) {
    params.set('search', query.search.trim());
  }
  if (query.statuses && query.statuses.length > 0) {
    params.set('status', query.statuses.join(','));
  }
  if (query.reasons && query.reasons.length > 0) {
    params.set('reason', query.reasons.join(','));
  }
  if (query.sortBy) {
    params.set('sortBy', query.sortBy);
  }
  if (query.sortOrder) {
    params.set('sortOrder', query.sortOrder);
  }
  if (query.page) {
    params.set('page', String(query.page));
  }
  if (query.pageSize) {
    params.set('pageSize', String(query.pageSize));
  }
  return params.toString();
}

export function fetchReturnRequests(
  query: Partial<ListRequestsQuery>,
  signal?: AbortSignal
): Promise<ListReturnRequestsResult> {
  const qs = buildRequestsQueryString(query);
  return requestJson<ListReturnRequestsResult>(
    `/api/requests${qs ? `?${qs}` : ''}`,
    { signal }
  );
}

export async function fetchReturnRequest(
  id: string,
  signal?: AbortSignal
): Promise<ReturnRequestDetailDto> {
  const data = await requestJson<{ request: ReturnRequestDetailDto }>(
    `/api/requests/${encodeURIComponent(id)}`,
    { signal }
  );
  return data.request;
}

export async function createReturnRequestApi(
  input: CreateRequestInput
): Promise<ReturnRequestDetailDto> {
  const data = await requestJson<{ request: ReturnRequestDetailDto }>(
    '/api/requests',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  return data.request;
}

export async function updateReturnRequestApi(
  id: string,
  input: UpdateRequestInput
): Promise<ReturnRequestDetailDto> {
  const data = await requestJson<{ request: ReturnRequestDetailDto }>(
    `/api/requests/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    }
  );
  return data.request;
}

export async function transitionReturnRequestApi(
  id: string,
  input: TransitionRequestInput
): Promise<ReturnRequestDetailDto> {
  const data = await requestJson<{ request: ReturnRequestDetailDto }>(
    `/api/requests/${encodeURIComponent(id)}/transition`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  return data.request;
}

export async function addReturnNoteApi(
  id: string,
  input: CreateNoteInput
): Promise<{ note: ReturnNoteDto; request: ReturnRequestDetailDto }> {
  return requestJson<{ note: ReturnNoteDto; request: ReturnRequestDetailDto }>(
    `/api/requests/${encodeURIComponent(id)}/notes`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}

export function removeReturnRequestApi(
  id: string
): Promise<{ removed: true; id: string; reference: string; status: string }> {
  return requestJson(`/api/requests/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function extractErrorMessage(err: unknown): {
  code?: string;
  message: string;
} {
  if (err instanceof ApiClientError) {
    return { code: err.code, message: err.message };
  }
  if (err instanceof Error) {
    return { message: err.message };
  }
  return { message: 'An unexpected error occurred.' };
}
