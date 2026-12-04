'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowDownUp,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  extractErrorMessage,
  fetchReturnRequests,
  removeReturnRequestApi,
  transitionReturnRequestApi,
} from '@/lib/api/client';
import {
  RETURN_REASONS,
  RETURN_STATUSES,
  SORTABLE_FIELDS,
  type ReturnReason,
  type ReturnStatus,
  type SortField,
  type SortOrder,
} from '@/lib/domain/returns';
import type {
  DeskCountsDto,
  ListReturnRequestsResult,
  ReturnRequestSummaryDto,
} from '@/lib/services/return-service';
import { CreateRequestModal } from './create-request-modal';
import {
  formatShortDate,
  ReasonBadge,
  ResolutionSummary,
  StatusBadge,
} from './status-badge';

const SORT_LABELS: Record<SortField, string> = {
  createdAt: 'Created Date',
  updatedAt: 'Last Updated',
  reference: 'Reference',
  status: 'Status',
  customerName: 'Customer Name',
  refundAmount: 'Refund Amount',
};

const EMPTY_COUNTS: DeskCountsDto = {
  total: 0,
  open: 0,
  inReview: 0,
  approved: 0,
  rejected: 0,
  completed: 0,
};

interface ReturnDeskDashboardProps {
  initialNotice?: string | null;
}

export function ReturnDeskDashboard({
  initialNotice = null,
}: ReturnDeskDashboardProps) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<ReturnStatus | ''>('');
  const [selectedReason, setSelectedReason] = useState<ReturnReason | ''>('');
  const [sortBy, setSortBy] = useState<SortField>('createdAt');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [data, setData] = useState<ListReturnRequestsResult | null>(null);
  const [fetchedKey, setFetchedKey] = useState<string | null>(null);
  const [manualRefreshCount, setManualRefreshCount] = useState(0);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<{
    code?: string;
    message: string;
  } | null>(null);
  const [actionError, setActionError] = useState<{
    code?: string;
    message: string;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const currentQueryKey = JSON.stringify({
    search: debouncedSearch,
    status: selectedStatus,
    reason: selectedReason,
    sortBy,
    sortOrder,
    page,
    pageSize,
  });

  // Debounce search input so we never fire a request on every keystroke
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setPage(1);
      setDebouncedSearch(trimmed);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  const reloadRequests = useCallback(async () => {
    setIsManualRefreshing(true);
    setFetchError(null);
    try {
      const result = await fetchReturnRequests({
        search: debouncedSearch || undefined,
        statuses: selectedStatus ? [selectedStatus] : [],
        reasons: selectedReason ? [selectedReason] : [],
        sortBy,
        sortOrder,
        page,
        pageSize,
      });
      setData(result);
      setFetchedKey(currentQueryKey);
    } catch (err) {
      setFetchError(extractErrorMessage(err));
    } finally {
      setIsManualRefreshing(false);
    }
  }, [
    debouncedSearch,
    selectedStatus,
    selectedReason,
    sortBy,
    sortOrder,
    page,
    pageSize,
    currentQueryKey,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetchReturnRequests(
      {
        search: debouncedSearch || undefined,
        statuses: selectedStatus ? [selectedStatus] : [],
        reasons: selectedReason ? [selectedReason] : [],
        sortBy,
        sortOrder,
        page,
        pageSize,
      },
      controller.signal
    )
      .then((result) => {
        if (!active) return;
        setFetchError(null);
        setData(result);
        setFetchedKey(currentQueryKey);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setFetchError(extractErrorMessage(err));
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    debouncedSearch,
    selectedStatus,
    selectedReason,
    sortBy,
    sortOrder,
    page,
    pageSize,
    currentQueryKey,
    manualRefreshCount,
  ]);

  const loading = data === null && fetchError === null;
  const refreshing =
    isManualRefreshing ||
    (data !== null && fetchedKey !== currentQueryKey && fetchError === null);

  function handleResetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedStatus('');
    setSelectedReason('');
    setSortBy('createdAt');
    setSortOrder('desc');
    setPage(1);
  }

  function handleStatusChipClick(status: ReturnStatus | '') {
    setSelectedStatus((prev) => (prev === status ? '' : status));
    setPage(1);
  }

  async function handleQuickTransition(
    item: ReturnRequestSummaryDto,
    toStatus: ReturnStatus
  ) {
    setActionError(null);
    setNotice(null);
    setBusyRowId(item.id);
    try {
      const updated = await transitionReturnRequestApi(item.id, { toStatus });
      setNotice(`${updated.reference} moved to ${updated.status}.`);
      await reloadRequests();
    } catch (err) {
      setActionError(extractErrorMessage(err));
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleQuickRemove(item: ReturnRequestSummaryDto) {
    const confirmed = window.confirm(
      `Take ${item.reference} (${item.customerName}) off the desk? Its record remains preserved in the database.`
    );
    if (!confirmed) return;

    setActionError(null);
    setNotice(null);
    setBusyRowId(item.id);
    try {
      const result = await removeReturnRequestApi(item.id);
      setNotice(`${result.reference} has been taken off the desk.`);
      await reloadRequests();
    } catch (err) {
      setActionError(extractErrorMessage(err));
    } finally {
      setBusyRowId(null);
    }
  }

  const counts = data?.counts ?? EMPTY_COUNTS;
  const items = data?.items ?? [];
  const pagination = data?.pagination ?? {
    page: 1,
    pageSize,
    totalItems: 0,
    totalPages: 1,
  };

  const hasActiveFilters =
    Boolean(debouncedSearch) || Boolean(selectedStatus) || Boolean(selectedReason);

  const isSearchPending = searchInput.trim() !== debouncedSearch;

  const startItem =
    pagination.totalItems === 0
      ? 0
      : (pagination.page - 1) * pagination.pageSize + 1;
  const endItem = Math.min(
    pagination.page * pagination.pageSize,
    pagination.totalItems
  );

  const kpiCards: Array<{
    label: string;
    value: number;
    status: ReturnStatus | '';
    accent: string;
  }> = [
    {
      label: 'All Active',
      value: counts.total,
      status: '',
      accent: 'border-slate-200 text-slate-900',
    },
    {
      label: 'Open',
      value: counts.open,
      status: 'Open',
      accent: 'border-sky-200 text-sky-900',
    },
    {
      label: 'In Review',
      value: counts.inReview,
      status: 'In Review',
      accent: 'border-amber-200 text-amber-900',
    },
    {
      label: 'Approved',
      value: counts.approved,
      status: 'Approved',
      accent: 'border-emerald-200 text-emerald-900',
    },
    {
      label: 'Rejected',
      value: counts.rejected,
      status: 'Rejected',
      accent: 'border-rose-200 text-rose-900',
    },
    {
      label: 'Completed',
      value: counts.completed,
      status: 'Completed',
      accent: 'border-slate-300 text-slate-900',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
                <RotateCcw className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
                  ReturnDesk
                </h1>
                <p className="truncate text-xs text-slate-500">
                  Customer returns &amp; replacement operations desk
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void reloadRequests()}
              disabled={loading || refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              aria-label="Refresh list"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-slate-800 sm:flex-none"
            >
              <Plus className="h-4 w-4" />
              <span>New Return Request</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
        {/* Notifications */}
        {notice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
              aria-label="Dismiss notice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <p className="font-medium">{actionError.message}</p>
                {actionError.code && (
                  <p className="mt-0.5 font-mono text-xs text-rose-700">
                    Server code: {actionError.code}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="rounded p-1 text-rose-700 hover:bg-rose-100"
              aria-label="Dismiss error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Desk Summary Strip */}
        <section aria-label="Desk status overview">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {kpiCards.map((card) => {
              const isSelected = selectedStatus === card.status;
              return (
                <button
                  key={card.label}
                  type="button"
                  onClick={() => handleStatusChipClick(card.status)}
                  className={`flex flex-col items-start rounded-xl border bg-white px-3.5 py-2.5 text-left transition ${
                    isSelected
                      ? 'border-slate-900 ring-2 ring-slate-900/10'
                      : `${card.accent} hover:border-slate-300`
                  }`}
                >
                  <span className="text-xs font-medium text-slate-500">
                    {card.label}
                  </span>
                  <span className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                    {loading && !data ? '—' : card.value}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Search, Filter & Sort Toolbar */}
        <section
          aria-label="Search and filters"
          className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:p-4"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                role="searchbox"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    setPage(1);
                    setDebouncedSearch(searchInput.trim());
                  }
                }}
                placeholder="Search customer, email, order #, or RET reference…"
                aria-label="Search return requests"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedSearch('');
                    setPage(1);
                  }}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-center">
              <select
                aria-label="Filter by status"
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value as ReturnStatus | '');
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="">All Statuses</option>
                {RETURN_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by reason"
                value={selectedReason}
                onChange={(e) => {
                  setSelectedReason(e.target.value as ReturnReason | '');
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="">All Reasons</option>
                {RETURN_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Sort by field"
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as SortField);
                    setPage(1);
                  }}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-slate-900 focus:outline-none"
                >
                  {SORTABLE_FIELDS.map((field) => (
                    <option key={field} value={field}>
                      Sort: {SORT_LABELS[field]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
                    setPage(1);
                  }}
                  title={`Order: ${sortOrder === 'desc' ? 'Descending' : 'Ascending'}`}
                  aria-label={`Toggle sort order (currently ${sortOrder})`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ArrowDownUp className="h-3.5 w-3.5" />
                  <span className="uppercase">{sortOrder}</span>
                </button>
              </div>
            </div>
          </div>

          {(hasActiveFilters || isSearchPending || refreshing) && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-200"
                  >
                    <X className="h-3 w-3" />
                    Reset filters
                  </button>
                )}
                {debouncedSearch && (
                  <span>
                    Search: <strong className="text-slate-700">{debouncedSearch}</strong>
                  </span>
                )}
              </div>
              {(isSearchPending || refreshing) && (
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Updating results…
                </span>
              )}
            </div>
          )}
        </section>

        {/* Main Content: Error / Loading / Empty / List */}
        {fetchError ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-white p-8 text-center shadow-2xs"
          >
            <AlertCircle className="mx-auto h-8 w-8 text-rose-600" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              Could not load return requests
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
              {fetchError.message}
            </p>
            {fetchError.code && (
              <p className="mt-1 font-mono text-xs text-rose-600">
                Error code: {fetchError.code}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setFetchError(null);
                setManualRefreshCount((c) => c + 1);
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        ) : loading && !data ? (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex animate-pulse flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-2">
                    <div className="h-4 w-28 rounded bg-slate-200" />
                    <div className="h-3.5 w-52 rounded bg-slate-100" />
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="h-6 w-20 rounded-full bg-slate-200" />
                    <div className="h-8 w-20 rounded-lg bg-slate-100" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <Inbox className="mx-auto h-9 w-9 text-slate-400" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              {hasActiveFilters
                ? 'No return requests match your filters'
                : 'No return requests on the desk'}
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              {hasActiveFilters
                ? 'Try clearing or adjusting your search query, status filter, or reason filter.'
                : 'Raise a return request to start tracking customer returns, replacements, and store credits.'}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Clear all filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                  Raise First Request
                </button>
              )}
            </div>
          </div>
        ) : (
          <div
            className={`space-y-4 transition-opacity ${
              refreshing ? 'opacity-70' : 'opacity-100'
            }`}
          >
            {/* Desktop Table */}
            <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs md:block">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50/80 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Reference
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Customer &amp; Order
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Item &amp; Reason
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Resolution
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {items.map((item) => {
                      const isBusy = busyRowId === item.id;
                      return (
                        <tr
                          key={item.id}
                          className="transition-colors hover:bg-slate-50/80"
                        >
                          <td className="px-4 py-3.5 align-top whitespace-nowrap">
                            <Link
                              href={`/requests/${item.id}`}
                              className="font-mono text-xs font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900"
                            >
                              {item.reference}
                            </Link>
                            <div className="mt-1 text-xs text-slate-500">
                              {formatShortDate(item.createdAt)}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="font-medium text-slate-900">
                              {item.customerName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {item.customerEmail}
                            </div>
                            <div className="mt-1 font-mono text-xs text-slate-600">
                              {item.orderNumber}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="font-medium text-slate-900">
                              {item.itemName}{' '}
                              <span className="font-normal text-slate-500">
                                × {item.quantity}
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center gap-2">
                              <ReasonBadge reason={item.reason} />
                              {item.notesCount > 0 && (
                                <span
                                  className="inline-flex items-center gap-1 text-xs text-slate-500"
                                  title={`${item.notesCount} note(s)`}
                                >
                                  <MessageSquare className="h-3.5 w-3.5" />
                                  {item.notesCount}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top whitespace-nowrap">
                            <StatusBadge status={item.status} />
                          </td>

                          <td className="px-4 py-3.5 align-top whitespace-nowrap">
                            <ResolutionSummary
                              resolution={item.resolution}
                              refundAmountCents={item.refundAmountCents}
                            />
                          </td>

                          <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {item.allowedTransitions.includes('In Review') && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleQuickTransition(item, 'In Review')
                                  }
                                  className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                                >
                                  Start Review
                                </button>
                              )}
                              {item.allowedTransitions.includes('Completed') && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleQuickTransition(item, 'Completed')
                                  }
                                  className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                                >
                                  Complete
                                </button>
                              )}
                              {item.canRemove && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleQuickRemove(item)}
                                  title="Take request off the desk"
                                  aria-label={`Remove ${item.reference} from desk`}
                                  className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <Link
                                href={`/requests/${item.id}`}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <span>Open</span>
                                <ArrowRight className="h-3 w-3" />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Card List (usable down to 375px) */}
            <div className="space-y-3 md:hidden">
              {items.map((item) => {
                const isBusy = busyRowId === item.id;
                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/requests/${item.id}`}
                          className="font-mono text-xs font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4"
                        >
                          {item.reference}
                        </Link>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatShortDate(item.createdAt)} ·{' '}
                          <span className="font-mono">{item.orderNumber}</span>
                        </p>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>

                    <div className="mt-3 space-y-1">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {item.customerName}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {item.customerEmail}
                      </p>
                      <p className="pt-1 text-sm text-slate-800">
                        {item.itemName}{' '}
                        <span className="text-slate-500">× {item.quantity}</span>
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <ReasonBadge reason={item.reason} />
                      <ResolutionSummary
                        resolution={item.resolution}
                        refundAmountCents={item.refundAmountCents}
                      />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <MessageSquare className="h-3.5 w-3.5" />
                        {item.notesCount}{' '}
                        {item.notesCount === 1 ? 'note' : 'notes'}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.allowedTransitions.includes('In Review') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleQuickTransition(item, 'In Review')
                            }
                            className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900"
                          >
                            Start Review
                          </button>
                        )}
                        {item.allowedTransitions.includes('Completed') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleQuickTransition(item, 'Completed')
                            }
                            className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900"
                          >
                            Complete
                          </button>
                        )}
                        {item.canRemove && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickRemove(item)}
                            aria-label={`Remove ${item.reference}`}
                            className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <Link
                          href={`/requests/${item.id}`}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                        >
                          <span>Open</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Pagination Bar */}
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center justify-between gap-3 sm:justify-start">
                <span>
                  Showing{' '}
                  <strong className="tabular-nums text-slate-900">
                    {startItem}–{endItem}
                  </strong>{' '}
                  of{' '}
                  <strong className="tabular-nums text-slate-900">
                    {pagination.totalItems}
                  </strong>{' '}
                  {pagination.totalItems === 1 ? 'request' : 'requests'}
                </span>

                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Previous</span>
                </button>
                <span className="tabular-nums">
                  Page <strong>{pagination.page}</strong> of{' '}
                  <strong>{pagination.totalPages}</strong>
                </span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() =>
                    setPage((p) => Math.min(pagination.totalPages, p + 1))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      <CreateRequestModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(created) => {
          setCreateOpen(false);
          setNotice(
            `Created return request ${created.reference} for ${created.customerName}.`
          );
          setPage(1);
          void reloadRequests();
        }}
      />
    </div>
  );
}
