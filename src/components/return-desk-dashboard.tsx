'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  Columns2,
  Command,
  Eye,
  Flame,
  Inbox,
  Layers,
  LayoutDashboard,
  LayoutList,
  Loader2,
  LogIn,
  LogOut,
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
  clearClientDemoAgent,
  DEFAULT_DEMO_AGENT,
  type DemoAgent,
} from '@/lib/auth/demo-session';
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
import { CommandPalette } from './command-palette';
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
  reasons: {
    damaged: 0,
    wrongItem: 0,
    sizeIssue: 0,
    notAsDescribed: 0,
    changedMind: 0,
  },
  resolutions: {
    refund: 0,
    replacement: 0,
    storeCredit: 0,
  },
};

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((val, i) => val === b[i]);
}

function ResolutionDonut({
  refund,
  replacement,
  storeCredit,
}: {
  refund: number;
  replacement: number;
  storeCredit: number;
}) {
  const total = refund + replacement + storeCredit;
  const radius = 26;
  const circumference = 2 * Math.PI * radius;

  if (total === 0) {
    return (
      <svg viewBox="0 0 72 72" className="h-18 w-18 shrink-0" aria-hidden="true">
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="8"
        />
        <text
          x="36"
          y="40"
          textAnchor="middle"
          className="fill-slate-400 text-[12px] font-semibold"
        >
          0
        </text>
      </svg>
    );
  }

  const seg1 = (refund / total) * circumference;
  const seg2 = (replacement / total) * circumference;
  const seg3 = (storeCredit / total) * circumference;

  return (
    <svg viewBox="0 0 72 72" className="h-18 w-18 shrink-0" aria-hidden="true">
      <circle
        cx="36"
        cy="36"
        r={radius}
        fill="none"
        stroke="#f1f5f9"
        strokeWidth="8"
      />
      <circle
        cx="36"
        cy="36"
        r={radius}
        fill="none"
        stroke="#10b981"
        strokeWidth="8"
        strokeDasharray={`${seg1} ${circumference}`}
        transform="rotate(-90 36 36)"
      />
      <circle
        cx="36"
        cy="36"
        r={radius}
        fill="none"
        stroke="#0ea5e9"
        strokeWidth="8"
        strokeDasharray={`${seg2} ${circumference}`}
        strokeDashoffset={-seg1}
        transform="rotate(-90 36 36)"
      />
      <circle
        cx="36"
        cy="36"
        r={radius}
        fill="none"
        stroke="#8b5cf6"
        strokeWidth="8"
        strokeDasharray={`${seg3} ${circumference}`}
        strokeDashoffset={-(seg1 + seg2)}
        transform="rotate(-90 36 36)"
      />
      <text
        x="36"
        y="40"
        textAnchor="middle"
        className="fill-slate-900 text-[13px] font-bold"
      >
        {total}
      </text>
    </svg>
  );
}

interface ReturnDeskDashboardProps {
  initialNotice?: string | null;
  initialAgent?: DemoAgent;
}

export function ReturnDeskDashboard({
  initialNotice = null,
  initialAgent = DEFAULT_DEMO_AGENT,
}: ReturnDeskDashboardProps) {
  const router = useRouter();
  const activeAgent = initialAgent;
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedStatuses, setSelectedStatuses] = useState<ReturnStatus[]>([]);
  const [selectedReason, setSelectedReason] = useState<ReturnReason | ''>('');
  const [sortBy, setSortBy] = useState<SortField>('createdAt');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [viewMode, setViewMode] = useState<'table' | 'split'>('table');
  const [splitSelectedId, setSplitSelectedId] = useState<string | null>(null);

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
  const [commandOpen, setCommandOpen] = useState(false);
  const [inspectId, setInspectId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const currentQueryKey = JSON.stringify({
    search: debouncedSearch,
    statuses: selectedStatuses,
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

  // Global keyboard shortcuts: Cmd/Ctrl+K command palette, "/" search, "n" create, "Esc" close drawer
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape' && inspectId) {
        setInspectId(null);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isTyping || createOpen || commandOpen || inspectId) return;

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
  }, [createOpen, commandOpen, inspectId]);

  const reloadRequests = useCallback(async () => {
    setIsManualRefreshing(true);
    setFetchError(null);
    try {
      const result = await fetchReturnRequests({
        search: debouncedSearch || undefined,
        statuses: selectedStatuses,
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
    selectedStatuses,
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
        statuses: selectedStatuses,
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
    selectedStatuses,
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

  function applyStatusFilter(next: ReturnStatus[]) {
    setSelectedStatuses(next);
    setPage(1);
  }

  function handleResetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedStatuses([]);
    setSelectedReason('');
    setSortBy('createdAt');
    setSortOrder('desc');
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
      const updated = await transitionReturnRequestApi(item.id, {
        toStatus,
        actorName: activeAgent.name,
      });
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
      if (splitSelectedId === item.id) {
        setSplitSelectedId(null);
      }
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

  const activeSplitId =
    viewMode === 'split'
      ? items.find((i) => i.id === splitSelectedId)?.id ?? items[0]?.id ?? null
      : null;

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    selectedStatuses.length > 0 ||
    Boolean(selectedReason);

  const isSearchPending = searchInput.trim() !== debouncedSearch;

  const startItem =
    pagination.totalItems === 0
      ? 0
      : (pagination.page - 1) * pagination.pageSize + 1;
  const endItem = Math.min(
    pagination.page * pagination.pageSize,
    pagination.totalItems
  );

  const reasonEntries: Array<{
    reason: ReturnReason;
    count: number;
    barColor: string;
  }> = [
    { reason: 'Damaged', count: counts.reasons.damaged, barColor: 'bg-rose-500' },
    {
      reason: 'Wrong Item',
      count: counts.reasons.wrongItem,
      barColor: 'bg-orange-500',
    },
    {
      reason: 'Size Issue',
      count: counts.reasons.sizeIssue,
      barColor: 'bg-indigo-500',
    },
    {
      reason: 'Not As Described',
      count: counts.reasons.notAsDescribed,
      barColor: 'bg-violet-500',
    },
    {
      reason: 'Changed Mind',
      count: counts.reasons.changedMind,
      barColor: 'bg-slate-500',
    },
  ];

  const sidebarViews: Array<{
    label: string;
    statuses: ReturnStatus[];
    count: number;
    icon: typeof Layers;
    dotColor?: string;
  }> = [
    {
      label: 'All Returns',
      statuses: [],
      count: counts.total,
      icon: Layers,
    },
    {
      label: 'Needs Action',
      statuses: ['Open', 'In Review'],
      count: counts.open + counts.inReview,
      icon: Flame,
      dotColor: 'bg-amber-400',
    },
    {
      label: 'Open',
      statuses: ['Open'],
      count: counts.open,
      icon: CircleDot,
      dotColor: 'bg-sky-400',
    },
    {
      label: 'In Review',
      statuses: ['In Review'],
      count: counts.inReview,
      icon: Clock,
      dotColor: 'bg-amber-400',
    },
    {
      label: 'Approved',
      statuses: ['Approved'],
      count: counts.approved,
      icon: ShieldCheck,
      dotColor: 'bg-emerald-400',
    },
    {
      label: 'Rejected',
      statuses: ['Rejected'],
      count: counts.rejected,
      icon: XCircle,
      dotColor: 'bg-rose-400',
    },
    {
      label: 'Completed',
      statuses: ['Completed'],
      count: counts.completed,
      icon: CheckCircle2,
      dotColor: 'bg-slate-400',
    },
  ];

  function handleSignOutDemo() {
    clearClientDemoAgent();
    router.push('/login');
  }

  const singleStatusDropdownValue =
    selectedStatuses.length === 1 ? selectedStatuses[0] : '';

  return (
    <div className="flex min-h-screen text-slate-900">
      {/* Obsidian App Sidebar (Desktop lg+) */}
      <aside className="hidden w-60 shrink-0 flex-col justify-between border-r border-slate-800/80 bg-[#0b0f19] px-3.5 py-4 text-slate-300 lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
        <div className="space-y-4">
          {/* Brand */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 shadow-md shadow-amber-500/20">
                <RotateCcw className="h-4.5 w-4.5 stroke-[2.25]" />
              </div>
              <div>
                <span className="block text-base font-bold tracking-tight text-white">
                  ReturnDesk
                </span>
                <span className="block text-[11px] text-slate-400">
                  Support Operations
                </span>
              </div>
            </div>
          </div>

          {/* Primary Raise CTA */}
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 shadow-sm shadow-amber-500/20 transition hover:bg-amber-300"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>New Return Request</span>
          </button>

          {/* Workspace Nav */}
          <div>
            <p className="px-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
              Workspace
            </p>
            <nav className="mt-1.5 space-y-0.5" aria-label="Workspace navigation">
              <button
                type="button"
                onClick={handleResetFilters}
                className="flex w-full items-center gap-2.5 rounded-xl bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-white ring-1 ring-white/10"
              >
                <LayoutDashboard className="h-3.5 w-3.5 text-amber-400" />
                <span>Dashboard</span>
              </button>
              <Link
                href="/login"
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-400 transition hover:bg-slate-800/50 hover:text-slate-100"
              >
                <LogIn className="h-3.5 w-3.5 text-slate-500" />
                <span>Demo Login</span>
              </Link>
            </nav>
          </div>

          {/* Lifecycle Stages */}
          <div>
            <p className="px-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
              Return Stages
            </p>
            <nav className="mt-1.5 space-y-0.5" aria-label="Return stages">
              {sidebarViews.map((view) => {
                const isActive = arraysEqual(selectedStatuses, view.statuses);
                const Icon = view.icon;
                return (
                  <button
                    key={view.label}
                    type="button"
                    onClick={() => applyStatusFilter(view.statuses)}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                      isActive
                        ? 'bg-slate-800/95 text-white shadow-inner ring-1 ring-white/10'
                        : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`h-3.5 w-3.5 ${
                          isActive ? 'text-amber-400' : 'text-slate-500'
                        }`}
                      />
                      <span>{view.label}</span>
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                        isActive
                          ? 'bg-amber-400/15 text-amber-300'
                          : 'bg-slate-800/80 text-slate-400'
                      }`}
                    >
                      {loading && !data ? '—' : view.count}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Reasons Quick Breakdown */}
          <div>
            <p className="px-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
              By Reason
            </p>
            <div className="mt-2 space-y-0.5">
              {reasonEntries.map((entry) => {
                const isActive = selectedReason === entry.reason;
                return (
                  <button
                    key={entry.reason}
                    type="button"
                    onClick={() => {
                      setSelectedReason((prev) =>
                        prev === entry.reason ? '' : entry.reason
                      );
                      setPage(1);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition ${
                      isActive
                        ? 'bg-slate-800 text-white ring-1 ring-amber-400/40'
                        : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${entry.barColor}`}
                      />
                      <span className="truncate">{entry.reason}</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {loading && !data ? '—' : entry.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Active Agent Profile Footer */}
        <div className="mt-3 rounded-xl border border-slate-800 bg-slate-900/90 p-2.5">
          <div className="flex items-center gap-2.5">
            <CustomerAvatar name={activeAgent.name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">
                {activeAgent.name}
              </p>
              <p className="truncate text-[11px] text-slate-400">
                {activeAgent.role}
              </p>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-1.5 border-t border-slate-800 pt-2">
            <Link
              href="/login"
              className="flex-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 text-center text-[11px] font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
            >
              Switch Agent
            </Link>
            <button
              type="button"
              onClick={handleSignOutDemo}
              title="Sign out to Demo Login"
              aria-label="Sign out to Demo Login"
              className="rounded-lg border border-slate-700 bg-slate-800/60 p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Operations Canvas */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Command Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between sm:px-6">
            <div className="flex items-center justify-between gap-3">
              {/* Mobile Brand (< lg) */}
              <div className="flex items-center gap-2.5 lg:hidden">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0b0f19] text-amber-400 shadow-xs">
                  <RotateCcw className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-base font-bold tracking-tight text-slate-900">
                    ReturnDesk
                  </h1>
                  <p className="truncate text-[11px] text-slate-500">
                    Returns &amp; refund workbench
                  </p>
                </div>
              </div>

              {/* Desktop Page Title (lg+) */}
              <div className="hidden items-center gap-2.5 lg:flex">
                <h1 className="text-lg font-bold tracking-tight text-slate-900">
                  Returns Dashboard
                </h1>
                <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  {arraysEqual(selectedStatuses, ['Open', 'In Review'])
                    ? 'Needs Action'
                    : selectedStatuses.length === 1
                      ? selectedStatuses[0]
                      : 'All Returns'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Command Palette Trigger */}
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="inline-flex flex-1 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2 text-xs font-medium text-slate-600 shadow-2xs transition hover:border-slate-300 hover:bg-white md:w-52 md:flex-none"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Search className="h-3.5 w-3.5 text-slate-400" />
                  <span className="truncate">Quick jump…</span>
                </span>
                <kbd className="hidden items-center gap-0.5 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200 sm:inline-flex">
                  <Command className="h-2.5 w-2.5" />K
                </kbd>
              </button>

              {/* View Mode Switcher (xl+) */}
              <div
                className="hidden items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 xl:inline-flex"
                role="group"
                aria-label="Layout view"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    viewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <LayoutList className="h-3.5 w-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('split')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    viewMode === 'split'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  <span>Split Desk</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => void reloadRequests()}
                disabled={loading || refreshing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
                aria-label="Refresh list"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>

              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 lg:hidden"
              >
                <LogIn className="h-3.5 w-3.5 text-slate-500" />
                <span className="hidden sm:inline">Demo Login</span>
              </Link>

              {/* New Return Request button visible on < lg (sidebar already has primary CTA on lg+) */}
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0f19] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-slate-800 lg:hidden"
              >
                <Plus className="h-3.5 w-3.5 text-amber-400" />
                <span>New Request</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-5 sm:px-6">
          {/* Alerts */}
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

          {/* 3-Card Bento Analytics Hero */}
          <section
            aria-label="Desk analytics overview"
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12"
          >
            {/* Card 1: Obsidian Pipeline Hero */}
            <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-[#0b0f19] via-[#111827] to-[#1e293b] p-5 text-white shadow-md md:col-span-2 xl:col-span-5">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full bg-amber-400/15 blur-2xl"
              />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-semibold tracking-wider text-amber-400 uppercase">
                    Active Desk Pipeline
                  </span>
                  <div className="mt-1 flex items-baseline gap-2.5">
                    <span className="text-3xl font-bold tracking-tight tabular-nums">
                      {loading && !data ? '—' : counts.total}
                    </span>
                    <span className="text-xs text-slate-400">
                      active requests ·{' '}
                      <strong className="text-amber-300 tabular-nums">
                        {counts.open + counts.inReview}
                      </strong>{' '}
                      awaiting decision
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => applyStatusFilter(['Open', 'In Review'])}
                  className="shrink-0 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-400/20"
                >
                  Triage Queue
                </button>
              </div>

              {/* Segmented Pipeline Bar */}
              {counts.total > 0 && (
                <div
                  aria-hidden="true"
                  className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-slate-800"
                >
                  <div
                    style={{ width: `${(counts.open / counts.total) * 100}%` }}
                    className="bg-sky-400 transition-all duration-300"
                  />
                  <div
                    style={{ width: `${(counts.inReview / counts.total) * 100}%` }}
                    className="bg-amber-400 transition-all duration-300"
                  />
                  <div
                    style={{ width: `${(counts.approved / counts.total) * 100}%` }}
                    className="bg-emerald-400 transition-all duration-300"
                  />
                  <div
                    style={{ width: `${(counts.rejected / counts.total) * 100}%` }}
                    className="bg-rose-400 transition-all duration-300"
                  />
                  <div
                    style={{ width: `${(counts.completed / counts.total) * 100}%` }}
                    className="bg-slate-400 transition-all duration-300"
                  />
                </div>
              )}

              {/* Clickable Stage Tiles */}
              <div className="mt-4 flex flex-wrap gap-2">
                {(
                  [
                    { status: 'Open', count: counts.open, dot: 'bg-sky-400' },
                    {
                      status: 'In Review',
                      count: counts.inReview,
                      dot: 'bg-amber-400',
                    },
                    {
                      status: 'Approved',
                      count: counts.approved,
                      dot: 'bg-emerald-400',
                    },
                    {
                      status: 'Rejected',
                      count: counts.rejected,
                      dot: 'bg-rose-400',
                    },
                    {
                      status: 'Completed',
                      count: counts.completed,
                      dot: 'bg-slate-300',
                    },
                  ] as const
                ).map((stage) => {
                  const selected = arraysEqual(selectedStatuses, [stage.status]);
                  return (
                    <button
                      key={stage.status}
                      type="button"
                      onClick={() =>
                        applyStatusFilter(selected ? [] : [stage.status])
                      }
                      className={`min-w-[86px] flex-1 rounded-xl border px-2.5 py-2 text-left transition ${
                        selected
                          ? 'border-amber-400 bg-white/15'
                          : 'border-white/10 bg-white/5 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${stage.dot}`}
                        />
                        <span className="whitespace-nowrap text-[11px] font-medium text-slate-300">
                          {stage.status}
                        </span>
                      </div>
                      <p className="mt-1 text-base font-bold tabular-nums text-white">
                        {loading && !data ? '—' : stage.count}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Card 2: Resolution Mix + Refund Exposure (SVG Donut) */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] xl:col-span-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    Refund Exposure
                  </span>
                  <p className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-900">
                    {loading && !data
                      ? '—'
                      : formatCurrency(counts.totalRefundCents)}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Approved &amp; completed cash refunds
                  </p>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/80">
                  <Banknote className="h-4.5 w-4.5" />
                </span>
              </div>

              <div className="mt-4 flex items-center gap-4 border-t border-slate-100 pt-3.5">
                <ResolutionDonut
                  refund={counts.resolutions.refund}
                  replacement={counts.resolutions.replacement}
                  storeCredit={counts.resolutions.storeCredit}
                />
                <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      Refund
                    </span>
                    <strong className="font-mono tabular-nums text-slate-900">
                      {counts.resolutions.refund}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <span className="h-2 w-2 rounded-full bg-sky-500" />
                      Replacement
                    </span>
                    <strong className="font-mono tabular-nums text-slate-900">
                      {counts.resolutions.replacement}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <span className="h-2 w-2 rounded-full bg-violet-500" />
                      Store Credit
                    </span>
                    <strong className="font-mono tabular-nums text-slate-900">
                      {counts.resolutions.storeCredit}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 3: Return Reason Intelligence */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] xl:col-span-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Reason Breakdown
                </span>
                {selectedReason && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedReason('');
                      setPage(1);
                    }}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-2.5">
                {reasonEntries.map((entry) => {
                  const pctWidth =
                    counts.total > 0
                      ? Math.max(6, Math.round((entry.count / counts.total) * 100))
                      : 0;
                  const active = selectedReason === entry.reason;
                  return (
                    <button
                      key={entry.reason}
                      type="button"
                      onClick={() => {
                        setSelectedReason((prev) =>
                          prev === entry.reason ? '' : entry.reason
                        );
                        setPage(1);
                      }}
                      className={`block w-full rounded-lg px-1.5 py-1 text-left transition ${
                        active ? 'bg-slate-100 ring-1 ring-slate-300' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-medium text-slate-700">
                          {entry.reason}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500">
                          {entry.count}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          style={{ width: `${pctWidth}%` }}
                          className={`h-full rounded-full ${entry.barColor} transition-all duration-300`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Search, Status Pills, Reason & Sort Bar */}
          <section
            aria-label="Search and filters"
            className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-4"
          >
            {/* Mobile/Tablet Quick Status Pill Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden">
              {sidebarViews.map((view) => {
                const isActive = arraysEqual(selectedStatuses, view.statuses);
                return (
                  <button
                    key={view.label}
                    type="button"
                    onClick={() => applyStatusFilter(view.statuses)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                      isActive
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span>{view.label}</span>
                    <span className="font-mono text-[11px] opacity-75">
                      {view.count}
                    </span>
                  </button>
                );
              })}
            </div>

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
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
                {searchInput ? (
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
                ) : (
                  <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline-block">
                    /
                  </kbd>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-center">
                <select
                  aria-label="Filter by status"
                  value={singleStatusDropdownValue}
                  onChange={(e) => {
                    const val = e.target.value as ReturnStatus | '';
                    applyStatusFilter(val ? [val] : []);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-slate-900 focus:outline-none"
                >
                  <option value="">
                    {selectedStatuses.length > 1
                      ? `Statuses (${selectedStatuses.length})`
                      : 'All Statuses'}
                  </option>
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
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
                  {selectedStatuses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => applyStatusFilter([])}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 hover:bg-slate-200"
                    >
                      <span>Status: {selectedStatuses.join(', ')}</span>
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

          {/* Main Content: Error / Loading / Empty / List or Split Desk */}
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
              {/* Split Desk Mode (xl+ when toggled) */}
              {viewMode === 'split' && (
                <div className="hidden gap-4 xl:grid xl:grid-cols-12">
                  <div className="col-span-5 max-h-[75vh] space-y-2.5 overflow-y-auto pr-1">
                    {items.map((item) => {
                      const active = activeSplitId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSplitSelectedId(item.id)}
                          className={`w-full rounded-2xl border p-4 text-left transition ${
                            active
                              ? 'border-slate-900 bg-white shadow-md ring-2 ring-slate-900/10'
                              : 'border-slate-200/90 bg-white/80 hover:border-slate-300 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {item.reference}
                            </span>
                            <StatusBadge status={item.status} />
                          </div>
                          <div className="mt-2.5 flex items-center gap-2.5">
                            <CustomerAvatar name={item.customerName} />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {item.customerName}
                              </p>
                              <p className="truncate text-xs text-slate-500">
                                {item.orderNumber} · {item.itemName} × {item.quantity}
                              </p>
                            </div>
                          </div>
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <ReasonBadge reason={item.reason} />
                            <ResolutionSummary
                              resolution={item.resolution}
                              refundAmountCents={item.refundAmountCents}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="col-span-7 max-h-[75vh] overflow-y-auto rounded-2xl border border-slate-200/90 bg-[#f6f7f9] shadow-sm">
                    {activeSplitId && (
                      <RequestWorkspace
                        key={activeSplitId}
                        requestId={activeSplitId}
                        mode="split"
                        defaultAgentName={activeAgent.name}
                        onMutated={() => {
                          void reloadRequests();
                        }}
                        onRemoved={(removed) => {
                          setSplitSelectedId(null);
                          setNotice(`${removed.reference} was taken off the desk.`);
                          void reloadRequests();
                        }}
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Desktop Table (always visible on md/lg; on xl only in table mode) */}
              <div
                className={`hidden overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] md:block ${
                  viewMode === 'split' ? 'xl:hidden' : ''
                }`}
              >
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50/90 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                      <tr>
                        <th scope="col" className="px-3.5 py-3">
                          Reference
                        </th>
                        <th scope="col" className="px-3.5 py-3">
                          Customer &amp; Order
                        </th>
                        <th scope="col" className="px-3.5 py-3">
                          Item &amp; Reason
                        </th>
                        <th scope="col" className="px-3.5 py-3">
                          Status &amp; Resolution
                        </th>
                        <th scope="col" className="px-3.5 py-3 text-right">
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
                            <td className="px-3.5 py-3.5 align-top whitespace-nowrap">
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

                            <td className="px-3.5 py-3.5 align-top">
                              <div className="flex items-start gap-2.5">
                                <CustomerAvatar name={item.customerName} />
                                <div className="min-w-0">
                                  <div className="font-medium text-slate-900">
                                    {item.customerName}
                                  </div>
                                  <div className="max-w-[190px] truncate text-xs text-slate-500">
                                    {item.customerEmail}
                                  </div>
                                  <div className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                                    {item.orderNumber}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="px-3.5 py-3.5 align-top">
                              <div className="font-medium text-slate-900">
                                {item.itemName}{' '}
                                <span className="font-normal whitespace-nowrap text-slate-500">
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

                            <td className="px-3.5 py-3.5 align-top whitespace-nowrap">
                              <div className="flex flex-col items-start gap-1.5">
                                <StatusBadge status={item.status} />
                                <ResolutionSummary
                                  resolution={item.resolution}
                                  refundAmountCents={item.refundAmountCents}
                                />
                              </div>
                            </td>

                            <td className="px-3.5 py-3.5 align-top text-right whitespace-nowrap">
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
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 shadow-2xs transition hover:border-slate-900 hover:bg-slate-900 hover:text-white"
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
                            <span className="whitespace-nowrap text-slate-500">
                              × {item.quantity}
                            </span>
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
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0b0f19] px-3 py-1.5 text-xs font-medium text-white"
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
      </div>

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

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onSelectRequest={(id) => {
          if (viewMode === 'split') {
            setSplitSelectedId(id);
          } else {
            setInspectId(id);
          }
        }}
        onCreateNew={() => setCreateOpen(true)}
        onFilterStatuses={applyStatusFilter}
        onResetAll={handleResetFilters}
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
              defaultAgentName={activeAgent.name}
              onCloseDrawer={() => setInspectId(null)}
              onMutated={() => {
                void reloadRequests();
              }}
              onRemoved={(removed) => {
                setInspectId(null);
                setNotice(`${removed.reference} was taken off the desk.`);
                void reloadRequests();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
