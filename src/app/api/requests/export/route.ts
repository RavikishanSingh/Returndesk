import { handleApiError } from '@/lib/api/errors';
import { buildCsvDocument } from '@/lib/domain/csv';
import {
  listQueryParamsSchema,
  parseCsvEnumParam,
  RETURN_REASONS,
  RETURN_STATUSES,
} from '@/lib/domain/returns';
import { exportReturnRequestsForCsv } from '@/lib/services/return-service';

const CSV_HEADERS = [
  'Reference',
  'Status',
  'Reason',
  'Resolution',
  'RefundAmountUSD',
  'CustomerName',
  'CustomerEmail',
  'CustomerPhone',
  'OrderNumber',
  'ItemName',
  'ItemSKU',
  'Quantity',
  'NotesCount',
  'IssueDescription',
  'CreatedAt',
  'UpdatedAt',
] as const;

/**
 * Streams active return requests matching current filters as a formula-safe RFC-4180 CSV file.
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
    });

    const items = await exportReturnRequestsForCsv({
      search: baseParams.search,
      statuses,
      reasons,
      sortBy: baseParams.sortBy,
      sortOrder: baseParams.sortOrder,
    });

    const csv = buildCsvDocument(
      CSV_HEADERS,
      items.map((item) => [
        { value: item.reference },
        { value: item.status },
        { value: item.reason },
        { value: item.resolution ?? '' },
        {
          value:
            item.refundAmount !== null ? item.refundAmount.toFixed(2) : '',
          isNumeric: true,
        },
        { value: item.customerName },
        { value: item.customerEmail },
        { value: item.customerPhone ?? '' },
        { value: item.orderNumber },
        { value: item.itemName },
        { value: item.itemSku ?? '' },
        { value: item.quantity, isNumeric: true },
        { value: item.notesCount, isNumeric: true },
        { value: item.issueDescription ?? '' },
        { value: item.createdAt },
        { value: item.updatedAt },
      ])
    );

    const dateTag = new Date().toISOString().slice(0, 10);
    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="returndesk-returns-${dateTag}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
