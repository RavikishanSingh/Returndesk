'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowDownUp,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  Command,
  Download,
  Eye,
  Inbox,
  Keyboard,
  LayoutDashboard,
  LayoutList,
  Loader2,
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
  CircleDot,
  Flame,
  Layers,
} from 'lucide-react';
import {
  downloadRequestsCsvApi,
  extractErrorMessage,
  fetchReturnRequests,
  removeReturnRequestApi,
  transitionReturnRequestApi,
} from '@/lib/api/client';
import {
  clearClientDemoAgent,
  DEFAULT_DEMO_AGENT,
  type DemoAgent,
} from '@/lib/auth/demo-session';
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
import { AnalyticsDashboard } from './analytics-dashboard';
import { AppSidebar, type WorkspaceTab } from './app-sidebar';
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

const KEYBOARD_SHORTCUTS: ReadonlyArray<{
  keys: readonly string[];
  label: string;
  description: string;
}> = [
  {
    keys: ['⌘K', 'Ctrl+K'],
    label: 'Quick jump',
    description: 'Open or toggle the Command Palette to jump to any request or status view.',
  },
  {
    keys: ['/'],
    label: 'Search',
    description: 'Focus the search bar immediately (switches to Returns Desk if needed).',
  },
  {
    keys: ['Enter'],
    label: 'Run search',
    description: 'Execute the current search query immediately without waiting for debounce.',
  },
  {
    keys: ['N'],
    label: 'New request',
    description: 'Open the Raise Return Request modal.',
  },
  {
    keys: ['Esc'],
    label: 'Close overlay',
    description: 'Close any open modal, inspector drawer, or command palette.',
  },
  {
    keys: ['?'],
    label: 'Shortcuts',
    description: 'Toggle this keyboard shortcuts reference.',
  },
];

const EMPTY_COUNTS: DeskCountsDto = {
  total: 0,
  open: 0,
  inReview: 0,
  approved: 0,
  rejected: 0,
  completed: 0,
  totalRefundCents: 0,
  avgDecisionHours: null,
  approvalRatePct: 0,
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
  dailyVolume: [],
  refundByReason: [],
  recentActivity: [],
};

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((val, i) => val === b[i]);
}

interface ReturnDeskDashboardProps {
  initialNotice?: string | null;
  initialAgent?: DemoAgent;
  initialTab?: WorkspaceTab;
  initialStatuses?: ReturnStatus[];
  initialReason?: ReturnReason | '';
  initialCreateOpen?: boolean;
}

export function ReturnDeskDashboard({
  initialNotice = null,
  initialAgent = DEFAULT_DEMO_AGENT,
  initialTab = 'dashboard',
  initialStatuses = [],
  initialReason = '',
  initialCreateOpen = false,
}: ReturnDeskDashboardProps) {
  const router = useRouter();
  const activeAgent = initialAgent;

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedStatuses, setSelectedStatuses] =
    useState<ReturnStatus[]>(initialStatuses);
  const [selectedReason, setSelectedReason] = useState<ReturnReason | ''>(
    initialReason
  );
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
  const [exportBusy, setExportBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(initialCreateOpen);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [inspectId, setInspectId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSlashFocusRef = useRef(false);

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

  // Global keyboard shortcuts: Cmd/Ctrl+K command palette, "/" search, "n" create, "?" help, "Esc" close
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShortcutsOpen(false);
        setCommandOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape' && shortcutsOpen) {
        setShortcutsOpen(false);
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

      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (shortcutsOpen) return;

      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        // Wait for keyup to move focus so Chromium/Playwright keystroke insertion completes
        // before the search input is active and never leaks a literal "/" character.
        pendingSlashFocusRef.current = true;
        if (activeTab === 'analytics') setActiveTab('desk');
      } else if (
        e.key.toLowerCase() === 'n' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault();
        setCreateOpen(true);
      }
    }

    function handleKeyUp(e: KeyboardEvent) {
      if (e.key === '/' && pendingSlashFocusRef.current) {
        pendingSlashFocusRef.current = false;
        searchInputRef.current?.focus();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      pendingSlashFocusRef.current = false;
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [createOpen, commandOpen, shortcutsOpen, inspectId, activeTab]);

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
    if (activeTab === 'analytics') {
      setActiveTab('desk');
    }
  }

  function applyReasonFilter(next: ReturnReason | '') {
    setSelectedReason(next);
    setPage(1);
    if (activeTab === 'analytics') {
      setActiveTab('desk');
    }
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

  function handleSignOut() {
    clearClientDemoAgent();
    router.push('/login');
    router.refresh();
  }

  async function handleExportCsv() {
    setActionError(null);
    setNotice(null);
    setExportBusy(true);
    try {
      const filename = await downloadRequestsCsvApi({
        search: debouncedSearch || undefined,
        statuses: selectedStatuses,
        reasons: selectedReason ? [selectedReason] : [],
        sortBy,
        sortOrder,
      });
      setNotice(`Exported matching returns to ${filename}.`);
    } catch (err) {
      setActionError(extractErrorMessage(err));
    } finally {
      setExportBusy(false);
    }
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

  const mobileStageChips: Array<{
    label: string;
    statuses: ReturnStatus[];
    count: number;
    icon: typeof Layers;
  }> = [
    { label: 'All Returns', statuses: [], count: counts.total, icon: Layers },
    {
      label: 'Needs Action',
      statuses: ['Open', 'In Review'],
      count: counts.open + counts.inReview,
      icon: Flame,
    },
    { label: 'Open', statuses: ['Open'], count: counts.open, icon: CircleDot },
    {
      label: 'In Review',
      statuses: ['In Review'],
      count: counts.inReview,
      icon: Clock,
    },
    {
      label: 'Approved',
      statuses: ['Approved'],
      count: counts.approved,
      icon: ShieldCheck,
    },
    {
      label: 'Rejected',
      statuses: ['Rejected'],
      count: counts.rejected,
      icon: XCircle,
    },
    {
      label: 'Completed',
      statuses: ['Completed'],
      count: counts.completed,
      icon: CheckCircle2,
    },
  ];

  const singleStatusDropdownValue =
    selectedStatuses.length === 1 ? selectedStatuses[0] : '';

  const pageHeading =
    activeTab === 'analytics'
      ? 'Analytics Overview'
      : activeTab === 'desk'
        ? 'Returns Desk'
        : 'Dashboard';

  return (
    <div className="flex min-h-screen text-slate-900">
      <AppSidebar
        activeAgent={activeAgent}
        activeTab={activeTab}
        selectedStatuses={selectedStatuses}
        selectedReason={selectedReason}
        counts={counts}
        loading={loading && !data}
        onSelectTab={setActiveTab}
        onSelectStatuses={applyStatusFilter}
        onSelectReason={applyReasonFilter}
        onNewRequest={() => setCreateOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Main Operations Canvas */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Command Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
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
                    {activeAgent.name}
                  </p>
                </div>
              </div>

              {/* Desktop Page Title (lg+) */}
              <div className="hidden items-center gap-2.5 lg:flex">
                <h1 className="text-lg font-bold tracking-tight text-slate-900">
                  {pageHeading}
                </h1>
                {activeTab !== 'analytics' && (
                  <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {arraysEqual(selectedStatuses, ['Open', 'In Review'])
                      ? 'Needs Action'
                      : selectedStatuses.length === 1
                        ? selectedStatuses[0]
                        : 'All Returns'}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Mobile Tab Switcher (< lg) */}
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 lg:hidden">
                {(
                  [
                    { tab: 'dashboard', label: 'Overview', icon: LayoutDashboard },
                    { tab: 'analytics', label: 'Analytics', icon: BarChart3 },
                    { tab: 'desk', label: 'Desk', icon: Inbox },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.tab;
                  return (
                    <button
                      key={item.tab}
                      type="button"
                      onClick={() => setActiveTab(item.tab)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium ${
                        active
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500'
                      }`}
                    >
                      <Icon className="h-3 w-3" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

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

              {/* View Mode Switcher (xl+ when not in analytics-only tab) */}
              {activeTab !== 'analytics' && (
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
              )}

              <button
                type="button"
                onClick={() => setShortcutsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
                aria-label="Keyboard shortcuts"
                title="View keyboard shortcuts (?)"
              >
                <Keyboard className="h-3.5 w-3.5 text-slate-500" />
                <span className="hidden md:inline">Shortcuts</span>
                <kbd className="hidden rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200 sm:inline">
                  ?
                </kbd>
              </button>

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

              {/* Mobile Sign Out & New Request (< lg) */}
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-2xs lg:hidden"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>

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

          {/* Animated Analytics Overview (shown in Dashboard compact + Analytics full) */}
          {(activeTab === 'dashboard' || activeTab === 'analytics') && (
            <AnalyticsDashboard
              counts={counts}
              loading={loading && !data}
              variant={activeTab === 'analytics' ? 'full' : 'compact'}
              selectedStatuses={selectedStatuses}
              selectedReason={selectedReason}
              onSelectStatuses={applyStatusFilter}
              onSelectReason={applyReasonFilter}
              onOpenRequest={(id) => setInspectId(id)}
              onOpenDeskTab={() => setActiveTab('desk')}
            />
          )}

          {/* Search, Filters & Table/Split Queue (shown in Dashboard & Desk tabs) */}
          {activeTab !== 'analytics' && (
            <>
              <section
                aria-label="Search and filters"
                className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-4"
              >
                {/* Mobile/Tablet Quick Stage Pill Strip */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden">
                  {mobileStageChips.map((view) => {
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
                      onChange={(e) =>
                        applyReasonFilter(e.target.value as ReturnReason | '')
                      }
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
                          setSortOrder((prev) =>
                            prev === 'desc' ? 'asc' : 'desc'
                          );
                          setPage(1);
                        }}
                        title={`Order: ${sortOrder === 'desc' ? 'Descending' : 'Ascending'}`}
                        aria-label={`Toggle sort order (currently ${sortOrder})`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ArrowDownUp className="h-3.5 w-3.5" />
                        <span className="uppercase">{sortOrder}</span>
                      </button>
                      <button
                        type="button"
                        disabled={exportBusy}
                        onClick={() => void handleExportCsv()}
                        title="Download filtered results as CSV"
                        aria-label="Export CSV"
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                      >
                        {exportBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden xl:inline">Export CSV</span>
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
                          onClick={() => applyReasonFilter('')}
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

              {/* Main List / Split Desk */}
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
                  {/* Split Desk Mode (xl+) */}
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
                                    {item.orderNumber} · {item.itemName} ×{' '}
                                    {item.quantity}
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
                              setNotice(
                                `${removed.reference} was taken off the desk.`
                              );
                              void reloadRequests();
                            }}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Desktop Table */}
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
                                          item.notesCount === 1
                                            ? 'note'
                                            : 'notes'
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
                                    {item.allowedTransitions.includes(
                                      'In Review'
                                    ) && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          void handleQuickTransition(
                                            item,
                                            'In Review'
                                          )
                                        }
                                        className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 transition hover:bg-amber-100 disabled:opacity-50"
                                      >
                                        Start Review
                                      </button>
                                    )}
                                    {item.allowedTransitions.includes(
                                      'Completed'
                                    ) && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          void handleQuickTransition(
                                            item,
                                            'Completed'
                                          )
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
                                        onClick={() =>
                                          void handleQuickRemove(item)
                                        }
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

                  {/* Mobile Card List */}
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
                                <span className="font-mono">
                                  {item.orderNumber}
                                </span>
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
                              {item.allowedTransitions.includes(
                                'In Review'
                              ) && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleQuickTransition(
                                      item,
                                      'In Review'
                                    )
                                  }
                                  className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900"
                                >
                                  Start Review
                                </button>
                              )}
                              {item.allowedTransitions.includes(
                                'Completed'
                              ) && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleQuickTransition(
                                      item,
                                      'Completed'
                                    )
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
            </>
          )}

          {/* Visible Keyboard Shortcuts Bar */}
          <footer
            aria-label="Keyboard shortcuts"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/80 px-4 py-2.5 text-xs text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.02)]"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <Keyboard className="h-3.5 w-3.5 text-slate-400" />
                <span>Shortcuts</span>
              </span>
              {KEYBOARD_SHORTCUTS.map((sc) => (
                <span
                  key={sc.label}
                  className="inline-flex items-center gap-1.5 text-[11px]"
                >
                  <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                    {sc.keys[0]}
                  </kbd>
                  <span className="text-slate-500">{sc.label}</span>
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="text-[11px] font-medium text-slate-500 underline decoration-slate-300 underline-offset-2 transition hover:text-slate-900"
            >
              Details
            </button>
          </footer>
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
          if (viewMode === 'split' && activeTab !== 'analytics') {
            setSplitSelectedId(id);
          } else {
            setInspectId(id);
          }
        }}
        onCreateNew={() => setCreateOpen(true)}
        onFilterStatuses={applyStatusFilter}
        onResetAll={handleResetFilters}
      />

      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 px-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="keyboard-shortcuts-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShortcutsOpen(false);
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-amber-400">
                  <Keyboard className="h-3.5 w-3.5" />
                </span>
                <div>
                  <h2
                    id="keyboard-shortcuts-title"
                    className="text-sm font-semibold text-slate-900"
                  >
                    Keyboard Shortcuts
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Active across the ReturnDesk workspace
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close shortcuts dialog"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ul className="divide-y divide-slate-100 px-5 py-2">
              {KEYBOARD_SHORTCUTS.map((sc) => (
                <li
                  key={sc.label}
                  className="flex items-start justify-between gap-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      {sc.label}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                      {sc.description}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 pt-0.5">
                    {sc.keys.map((keyLabel) => (
                      <kbd
                        key={keyLabel}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-semibold text-slate-800 shadow-2xs"
                      >
                        {keyLabel}
                      </kbd>
                    ))}
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-[11px] text-slate-500">
              <span>Disabled automatically while typing in inputs</span>
              <span className="font-mono">ESC to close</span>
            </div>
          </div>
        </div>
      )}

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
