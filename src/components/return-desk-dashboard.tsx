'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowDownUp,
  ArrowRight,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Clock,
  Eye,
  Inbox,
  Layers,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  extractErrorMessage,
  fetchReturnRequests,
  removeReturnRequestApi,
  transitionReturnRequestApi,
} from '@/lib/api/client';
import {
  formatCurrency,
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
import { RequestWorkspace } from './request-workspace';
import {
  CustomerAvatar,
  formatRelativeTime,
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
  totalRefundCents: 0,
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
  const [inspectId, setInspectId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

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

  // Keyboard ergonomics: "/" focuses search, "n" opens New Request, "Escape" closes drawer
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape' && inspectId) {
        setInspectId(null);
        return;
      }

      if (isTyping || createOpen || inspectId) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setCreateOpen(true);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [createOpen, inspectId]);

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

  const pct = (count: number) =>
    counts.total > 0 ? Math.round((count / counts.total) * 100) : 0;

  const kpiCards: Array<{
    label: string;
    value: number;
    status: ReturnStatus | '';
    barColor: string;
    icon: typeof Layers;
    iconColor: string;
  }> = [
    {
      label: 'All Active',
      value: counts.total,
      status: '',
      barColor: 'bg-slate-900',
      icon: Layers,
      iconColor: 'text-slate-600',
    },
    {
      label: 'Open',
      value: counts.open,
      status: 'Open',
      barColor: 'bg-sky-500',
      icon: CircleDot,
      iconColor: 'text-sky-600',
    },
    {
      label: 'In Review',
      value: counts.inReview,
      status: 'In Review',
      barColor: 'bg-amber-500',
      icon: Clock,
      iconColor: 'text-amber-600',
    },
    {
      label: 'Approved',
      value: counts.approved,
      status: 'Approved',
      barColor: 'bg-emerald-500',
      icon: ShieldCheck,
      iconColor: 'text-emerald-600',
    },
    {
      label: 'Rejected',
      value: counts.rejected,
      status: 'Rejected',
      barColor: 'bg-rose-500',
      icon: XCircle,
      iconColor: 'text-rose-600',
    },
    {
      label: 'Completed',
      value: counts.completed,
      status: 'Completed',
      barColor: 'bg-slate-700',
      icon: CheckCircle2,
      iconColor: 'text-slate-700',
    },
  ];

  return (
    <div className="min-h-screen text-slate-900">
      {/* Top Navigation & Brand Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 md:flex-row md:items-center md:justify-between sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
                <RotateCcw className="h-4.5 w-4.5" />
                <span
                  aria-hidden="true"
                  className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-amber-400"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                    ReturnDesk
                  </h1>
                  <span className="hidden items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 sm:inline-flex">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    PostgreSQL
                  </span>
                </div>
                <p className="truncate text-xs text-slate-500">
                  Returns, replacements &amp; refund operations console
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500 lg:flex">
              <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200">
                /
              </kbd>
              <span>Search</span>
              <span className="text-slate-300">·</span>
              <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200">
                N
              </kbd>
              <span>New</span>
            </div>

            <button
              type="button"
              onClick={() => void reloadRequests()}
              disabled={loading || refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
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
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium whitespace-nowrap text-white shadow-sm transition hover:bg-slate-800 md:flex-none"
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
            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 shadow-2xs"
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
            className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 shadow-2xs"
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

        {/* Desk Summary & Live Pipeline Insights */}
        <section
          aria-label="Desk status overview"
          className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-4"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-900">
                Pipeline Distribution
              </span>
              <span className="text-slate-300">·</span>
              <span>
                <strong className="tabular-nums text-slate-900">
                  {counts.open + counts.inReview}
                </strong>{' '}
                awaiting action
              </span>
            </div>

            <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-1 text-xs text-emerald-900">
              <Banknote className="h-3.5 w-3.5 text-emerald-600" />
              <span>Approved/Settled Refunds:</span>
              <strong className="font-mono tabular-nums">
                {loading && !data
                  ? '—'
                  : formatCurrency(counts.totalRefundCents)}
              </strong>
            </div>
          </div>

          {/* Segmented Pipeline Distribution Bar */}
          {counts.total > 0 && (
            <div
              aria-hidden="true"
              className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100"
            >
              <div
                style={{ width: `${(counts.open / counts.total) * 100}%` }}
                className="bg-sky-500 transition-all duration-300"
              />
              <div
                style={{ width: `${(counts.inReview / counts.total) * 100}%` }}
                className="bg-amber-400 transition-all duration-300"
              />
              <div
                style={{ width: `${(counts.approved / counts.total) * 100}%` }}
                className="bg-emerald-500 transition-all duration-300"
              />
              <div
                style={{ width: `${(counts.rejected / counts.total) * 100}%` }}
                className="bg-rose-500 transition-all duration-300"
              />
              <div
                style={{ width: `${(counts.completed / counts.total) * 100}%` }}
                className="bg-slate-800 transition-all duration-300"
              />
            </div>
          )}

          {/* 6 Clickable Status KPI Cards */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {kpiCards.map((card) => {
              const isSelected = selectedStatus === card.status;
              const Icon = card.icon;
              return (
                <button
                  key={card.label}
                  type="button"
                  onClick={() => handleStatusChipClick(card.status)}
                  className={`group relative flex flex-col items-start overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : 'border-slate-200/90 bg-slate-50/50 text-slate-900 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 top-0 h-0.5 ${
                      isSelected ? 'bg-amber-400' : card.barColor
                    }`}
                  />
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className={`text-xs font-medium ${
                        isSelected ? 'text-slate-200' : 'text-slate-500'
                      }`}
                    >
                      {card.label}
                    </span>
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        isSelected ? 'text-amber-400' : card.iconColor
                      }`}
                    />
                  </div>
                  <div className="mt-1.5 flex w-full items-baseline justify-between gap-1">
                    <span className="text-xl font-bold tabular-nums">
                      {loading && !data ? '—' : card.value}
                    </span>
                    {card.status !== '' && counts.total > 0 && (
                      <span
                        className={`text-[11px] tabular-nums ${
                          isSelected ? 'text-slate-300' : 'text-slate-400'
                        }`}
                      >
                        {pct(card.value)}%
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Search, Filter & Sort Toolbar */}
        <section
          aria-label="Search and filters"
          className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-4"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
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
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-slate-900 focus:outline-none"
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
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-slate-900 focus:outline-none"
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
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-slate-900 focus:outline-none"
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
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ArrowDownUp className="h-3.5 w-3.5" />
                  <span className="uppercase">{sortOrder}</span>
                </button>
              </div>
            </div>
          </div>

          {(hasActiveFilters || isSearchPending || refreshing) && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
              <div className="flex flex-wrap items-center gap-1.5">
                {debouncedSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setDebouncedSearch('');
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 hover:bg-slate-200"
                  >
                    <span>Query: &ldquo;{debouncedSearch}&rdquo;</span>
                    <X className="h-3 w-3" />
                  </button>
                )}
                {selectedStatus && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStatus('');
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 hover:bg-slate-200"
                  >
                    <span>Status: {selectedStatus}</span>
                    <X className="h-3 w-3" />
                  </button>
                )}
                {selectedReason && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedReason('');
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 hover:bg-slate-200"
                  >
                    <span>Reason: {selectedReason}</span>
                    <X className="h-3 w-3" />
                  </button>
                )}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="ml-1 text-xs font-medium text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
                  >
                    Reset all
                  </button>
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
            className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-2xs"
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
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        ) : loading && !data ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex animate-pulse flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-full bg-slate-200" />
                    <div className="space-y-2">
                      <div className="h-4 w-32 rounded bg-slate-200" />
                      <div className="h-3.5 w-52 rounded bg-slate-100" />
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="h-6 w-20 rounded-full bg-slate-200" />
                    <div className="h-8 w-24 rounded-lg bg-slate-100" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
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
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Clear all filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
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
            <div className="hidden overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] md:block">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50/90 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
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
                      const isInspecting = inspectId === item.id;
                      return (
                        <tr
                          key={item.id}
                          className={`group transition-colors ${
                            isInspecting
                              ? 'bg-amber-50/40'
                              : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td className="px-4 py-3.5 align-top whitespace-nowrap">
                            <Link
                              href={`/requests/${item.id}`}
                              className="font-mono text-xs font-bold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900"
                            >
                              {item.reference}
                            </Link>
                            <div
                              className="mt-1 text-xs text-slate-500"
                              title={formatShortDate(item.createdAt)}
                            >
                              {formatRelativeTime(item.createdAt)}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="flex items-start gap-2.5">
                              <CustomerAvatar name={item.customerName} />
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900">
                                  {item.customerName}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {item.customerEmail}
                                </div>
                                <div className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                                  {item.orderNumber}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="font-medium text-slate-900">
                              {item.itemName}{' '}
                              <span className="font-normal text-slate-500">
                                × {item.quantity}
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <ReasonBadge reason={item.reason} />
                              {item.notesCount > 0 && (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                                  title={`${item.notesCount} ${
                                    item.notesCount === 1 ? 'note' : 'notes'
                                  }`}
                                >
                                  <MessageSquare className="h-3 w-3" />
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
                                  className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 transition hover:bg-amber-100 disabled:opacity-50"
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
                                  className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50"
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
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setInspectId(item.id)}
                                title={`Quick inspect ${item.reference}`}
                                aria-label={`Inspect ${item.reference}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                              >
                                <Eye className="h-3 w-3" />
                                <span>Inspect</span>
                              </button>
                              <Link
                                href={`/requests/${item.id}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 shadow-2xs transition hover:bg-slate-900 hover:text-white hover:border-slate-900"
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
                    className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/requests/${item.id}`}
                          className="font-mono text-xs font-bold text-slate-900 underline decoration-slate-300 underline-offset-4"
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

                    <div className="mt-3 flex items-start gap-2.5">
                      <CustomerAvatar name={item.customerName} />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {item.customerName}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {item.customerEmail}
                        </p>
                        <p className="pt-0.5 text-sm text-slate-800">
                          {item.itemName}{' '}
                          <span className="text-slate-500">× {item.quantity}</span>
                        </p>
                      </div>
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
                            className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900"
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
                            className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900"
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
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <Link
                          href={`/requests/${item.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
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
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 text-xs text-slate-600 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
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
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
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
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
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
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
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

      {/* Slide-Over Quick-Inspect Drawer */}
      {inspectId && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Return request inspector"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectId(null);
          }}
        >
          <div className="h-full w-full max-w-2xl overflow-y-auto bg-[#f6f7f9] shadow-2xl">
            <RequestWorkspace
              requestId={inspectId}
              mode="drawer"
              onCloseDrawer={() => setInspectId(null)}
              onMutated={() => {
                void reloadRequests();
              }}
              onRemoved={(removed) => {
                setInspectId(null);
                setNotice(
                  `${removed.reference} was taken off the desk (record preserved in database).`
                );
                void reloadRequests();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
