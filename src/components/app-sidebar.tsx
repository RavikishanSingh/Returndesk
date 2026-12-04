'use client';

import Link from 'next/link';
import {
  BarChart3,
  CheckCircle2,
  CircleDot,
  Clock,
  Flame,
  Inbox,
  Layers,
  LayoutDashboard,
  LogOut,
  Plus,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { DemoAgent } from '@/lib/auth/demo-session';
import type { ReturnReason, ReturnStatus } from '@/lib/domain/returns';
import type { DeskCountsDto } from '@/lib/services/return-service';
import { CustomerAvatar } from './status-badge';

export type WorkspaceTab = 'dashboard' | 'analytics' | 'desk';

interface AppSidebarProps {
  activeAgent: DemoAgent;
  activeTab: WorkspaceTab | 'detail';
  selectedStatuses?: ReturnStatus[];
  selectedReason?: ReturnReason | '';
  counts?: DeskCountsDto | null;
  loading?: boolean;
  onSelectTab?: (tab: WorkspaceTab) => void;
  onSelectStatuses?: (statuses: ReturnStatus[]) => void;
  onSelectReason?: (reason: ReturnReason | '') => void;
  onNewRequest?: () => void;
  onSignOut: () => void;
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((val, i) => val === b[i]);
}

export function AppSidebar({
  activeAgent,
  activeTab,
  selectedStatuses = [],
  selectedReason = '',
  counts = null,
  loading = false,
  onSelectTab,
  onSelectStatuses,
  onSelectReason,
  onNewRequest,
  onSignOut,
}: AppSidebarProps) {
  const stageItems: Array<{
    label: string;
    statuses: ReturnStatus[];
    count: number | null;
    icon: typeof Layers;
    href: string;
  }> = [
    {
      label: 'All Returns',
      statuses: [],
      count: counts ? counts.total : null,
      icon: Layers,
      href: '/?tab=desk',
    },
    {
      label: 'Needs Action',
      statuses: ['Open', 'In Review'],
      count: counts ? counts.open + counts.inReview : null,
      icon: Flame,
      href: '/?tab=desk&status=Open,In%20Review',
    },
    {
      label: 'Open',
      statuses: ['Open'],
      count: counts ? counts.open : null,
      icon: CircleDot,
      href: '/?tab=desk&status=Open',
    },
    {
      label: 'In Review',
      statuses: ['In Review'],
      count: counts ? counts.inReview : null,
      icon: Clock,
      href: '/?tab=desk&status=In%20Review',
    },
    {
      label: 'Approved',
      statuses: ['Approved'],
      count: counts ? counts.approved : null,
      icon: ShieldCheck,
      href: '/?tab=desk&status=Approved',
    },
    {
      label: 'Rejected',
      statuses: ['Rejected'],
      count: counts ? counts.rejected : null,
      icon: XCircle,
      href: '/?tab=desk&status=Rejected',
    },
    {
      label: 'Completed',
      statuses: ['Completed'],
      count: counts ? counts.completed : null,
      icon: CheckCircle2,
      href: '/?tab=desk&status=Completed',
    },
  ];

  const reasonItems: Array<{
    reason: ReturnReason;
    count: number | null;
    dotColor: string;
  }> = [
    {
      reason: 'Damaged',
      count: counts ? counts.reasons.damaged : null,
      dotColor: 'bg-rose-400',
    },
    {
      reason: 'Wrong Item',
      count: counts ? counts.reasons.wrongItem : null,
      dotColor: 'bg-orange-400',
    },
    {
      reason: 'Size Issue',
      count: counts ? counts.reasons.sizeIssue : null,
      dotColor: 'bg-indigo-400',
    },
    {
      reason: 'Not As Described',
      count: counts ? counts.reasons.notAsDescribed : null,
      dotColor: 'bg-violet-400',
    },
    {
      reason: 'Changed Mind',
      count: counts ? counts.reasons.changedMind : null,
      dotColor: 'bg-slate-400',
    },
  ];

  return (
    <aside className="hidden w-60 shrink-0 flex-col justify-between border-r border-slate-800/80 bg-[#0b0f19] px-3.5 py-4 text-slate-300 lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
      <div className="space-y-4">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2.5 px-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 shadow-md shadow-amber-500/20">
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
        </Link>

        {/* Primary Raise CTA */}
        {onNewRequest ? (
          <button
            type="button"
            onClick={onNewRequest}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 shadow-sm shadow-amber-500/20 transition hover:bg-amber-300"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>New Return Request</span>
          </button>
        ) : (
          <Link
            href="/?new=1"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 shadow-sm shadow-amber-500/20 transition hover:bg-amber-300"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>New Return Request</span>
          </Link>
        )}

        {/* Workspace Navigation (Dashboard, Analytics, Returns Desk) */}
        <div>
          <p className="px-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Workspace
          </p>
          <nav className="mt-1.5 space-y-0.5" aria-label="Workspace navigation">
            {(
              [
                {
                  tab: 'dashboard',
                  label: 'Dashboard',
                  icon: LayoutDashboard,
                  href: '/',
                },
                {
                  tab: 'analytics',
                  label: 'Analytics',
                  icon: BarChart3,
                  href: '/?tab=analytics',
                },
                {
                  tab: 'desk',
                  label: 'Returns Desk',
                  icon: Inbox,
                  href: '/?tab=desk',
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive =
                activeTab === item.tab ||
                (activeTab === 'detail' && item.tab === 'desk');
              const classes = `flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                isActive
                  ? 'bg-slate-800/90 text-white ring-1 ring-white/10'
                  : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
              }`;

              return onSelectTab ? (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onSelectTab(item.tab)}
                  className={classes}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      isActive ? 'text-amber-400' : 'text-slate-500'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              ) : (
                <Link key={item.tab} href={item.href} className={classes}>
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      isActive ? 'text-amber-400' : 'text-slate-500'
                    }`}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Return Stages */}
        <div>
          <p className="px-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Return Stages
          </p>
          <nav className="mt-1.5 space-y-0.5" aria-label="Return stages">
            {stageItems.map((stage) => {
              const Icon = stage.icon;
              const isActive =
                activeTab !== 'detail' &&
                activeTab !== 'analytics' &&
                arraysEqual(selectedStatuses, stage.statuses);

              const content = (
                <>
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        isActive ? 'text-amber-400' : 'text-slate-500'
                      }`}
                    />
                    <span>{stage.label}</span>
                  </span>
                  {stage.count !== null && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                        isActive
                          ? 'bg-amber-400/15 text-amber-300'
                          : 'bg-slate-800/80 text-slate-400'
                      }`}
                    >
                      {loading ? '—' : stage.count}
                    </span>
                  )}
                </>
              );

              const classes = `flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                isActive
                  ? 'bg-slate-800/95 text-white shadow-inner ring-1 ring-white/10'
                  : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
              }`;

              return onSelectStatuses ? (
                <button
                  key={stage.label}
                  type="button"
                  onClick={() => onSelectStatuses(stage.statuses)}
                  className={classes}
                >
                  {content}
                </button>
              ) : (
                <Link key={stage.label} href={stage.href} className={classes}>
                  {content}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* By Reason */}
        <div>
          <p className="px-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            By Reason
          </p>
          <div className="mt-1.5 space-y-0.5">
            {reasonItems.map((entry) => {
              const isActive =
                activeTab !== 'detail' && selectedReason === entry.reason;
              const classes = `flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition ${
                isActive
                  ? 'bg-slate-800 text-white ring-1 ring-amber-400/40'
                  : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
              }`;

              const inner = (
                <>
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${entry.dotColor}`}
                    />
                    <span className="truncate">{entry.reason}</span>
                  </span>
                  {entry.count !== null && (
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {loading ? '—' : entry.count}
                    </span>
                  )}
                </>
              );

              return onSelectReason ? (
                <button
                  key={entry.reason}
                  type="button"
                  onClick={() =>
                    onSelectReason(isActive ? '' : entry.reason)
                  }
                  className={classes}
                >
                  {inner}
                </button>
              ) : (
                <Link
                  key={entry.reason}
                  href={`/?tab=desk&reason=${encodeURIComponent(entry.reason)}`}
                  className={classes}
                >
                  {inner}
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Signed-in Agent Profile Footer */}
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
            onClick={onSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg border border-slate-700 bg-slate-800/60 p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
