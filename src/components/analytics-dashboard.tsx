'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Banknote,
  Clock,
  Layers,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { formatCurrency, type ReturnReason, type ReturnStatus } from '@/lib/domain/returns';
import type {
  DailyVolumePoint,
  DeskCountsDto,
} from '@/lib/services/return-service';
import { formatRelativeTime } from './status-badge';

function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
}) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const start = 0;
    const duration = 550;
    const startTime = performance.now();
    let frameId = 0;

    function tick(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(start + (value - start) * eased);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString('en-US');

  return (
    <span className="tabular-nums">
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

function VolumeAreaChart({ points }: { points: DailyVolumePoint[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center text-xs text-slate-400">
        No trend data yet
      </div>
    );
  }

  const width = 560;
  const height = 165;
  const padX = 16;
  const padTop = 16;
  const padBottom = 26;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;
  const maxVal = Math.max(2, ...points.map((p) => p.total));

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1
        ? padX + innerW / 2
        : padX + (idx / (points.length - 1)) * innerW;
    const yTotal = padTop + innerH - (pt.total / maxVal) * innerH;
    const yApproved = padTop + innerH - (pt.approved / maxVal) * innerH;
    return { x, yTotal, yApproved, pt };
  });

  const buildSmoothPath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const cpX = (curr.x + next.x) / 2;
      d += ` C ${cpX} ${curr.y}, ${cpX} ${next.y}, ${next.x} ${next.y}`;
    }
    return d;
  };

  const totalLine = buildSmoothPath(coords.map((c) => ({ x: c.x, y: c.yTotal })));
  const approvedLine = buildSmoothPath(
    coords.map((c) => ({ x: c.x, y: c.yApproved }))
  );
  const baselineY = padTop + innerH;
  const areaPath = `${totalLine} L ${coords[coords.length - 1].x} ${baselineY} L ${coords[0].x} ${baselineY} Z`;

  const activePoint = hoveredIdx !== null ? coords[hoveredIdx] : coords[coords.length - 1];

  return (
    <div className="relative">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            Opened
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Approved / Completed
          </span>
        </div>
        {activePoint && (
          <span className="rounded-md border border-white/10 bg-white/10 px-2 py-0.5 font-mono text-[11px] text-amber-200">
            {activePoint.pt.label}: {activePoint.pt.total} opened ·{' '}
            {activePoint.pt.approved} approved
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-44 w-full overflow-visible"
        role="img"
        aria-label="14-day return inflow trend chart"
      >
        <defs>
          <linearGradient id="rdAmberArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal dashed grid lines */}
        {[0, 0.5, 1].map((ratio) => {
          const y = padTop + innerH * (1 - ratio);
          return (
            <line
              key={ratio}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="rgba(148,163,184,0.16)"
              strokeDasharray="3 4"
            />
          );
        })}

        {/* Area Fill */}
        <path d={areaPath} fill="url(#rdAmberArea)" />

        {/* Approved Line */}
        <path
          d={approvedLine}
          fill="none"
          stroke="#34d399"
          strokeWidth="2"
          strokeLinecap="round"
          className="animate-draw-stroke"
        />

        {/* Total Inflow Line */}
        <path
          d={totalLine}
          fill="none"
          stroke="#fbbf24"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="animate-draw-stroke"
        />

        {/* Hover targets + X labels */}
        {coords.map((c, idx) => {
          const isHovered = hoveredIdx === idx;
          const showLabel = idx === 0 || idx === Math.floor(coords.length / 2) || idx === coords.length - 1;
          return (
            <g
              key={c.pt.date}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={c.x - innerW / coords.length / 2}
                y={padTop}
                width={innerW / coords.length}
                height={innerH}
                fill="transparent"
              />
              {isHovered && (
                <line
                  x1={c.x}
                  x2={c.x}
                  y1={padTop}
                  y2={baselineY}
                  stroke="rgba(251,191,36,0.45)"
                  strokeWidth="1"
                />
              )}
              <circle
                cx={c.x}
                cy={c.yTotal}
                r={isHovered ? 4.5 : 2.5}
                fill={isHovered ? '#fbbf24' : '#0b0f19'}
                stroke="#fbbf24"
                strokeWidth="2"
              />
              {showLabel && (
                <text
                  x={c.x}
                  y={height - 4}
                  textAnchor={
                    idx === 0
                      ? 'start'
                      : idx === coords.length - 1
                        ? 'end'
                        : 'middle'
                  }
                  className="fill-slate-400 text-[10px]"
                >
                  {c.pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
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
  const radius = 30;
  const circumference = 2 * Math.PI * radius;

  if (total === 0) {
    return (
      <svg viewBox="0 0 80 80" className="h-20 w-20 shrink-0" aria-hidden="true">
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="9"
        />
        <text
          x="40"
          y="45"
          textAnchor="middle"
          className="fill-slate-400 text-[13px] font-semibold"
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
    <svg viewBox="0 0 80 80" className="h-20 w-20 shrink-0" aria-hidden="true">
      <circle
        cx="40"
        cy="40"
        r={radius}
        fill="none"
        stroke="#f1f5f9"
        strokeWidth="9"
      />
      <circle
        cx="40"
        cy="40"
        r={radius}
        fill="none"
        stroke="#10b981"
        strokeWidth="9"
        strokeDasharray={`${seg1} ${circumference}`}
        transform="rotate(-90 40 40)"
        className="transition-all duration-700"
      />
      <circle
        cx="40"
        cy="40"
        r={radius}
        fill="none"
        stroke="#0ea5e9"
        strokeWidth="9"
        strokeDasharray={`${seg2} ${circumference}`}
        strokeDashoffset={-seg1}
        transform="rotate(-90 40 40)"
        className="transition-all duration-700"
      />
      <circle
        cx="40"
        cy="40"
        r={radius}
        fill="none"
        stroke="#8b5cf6"
        strokeWidth="9"
        strokeDasharray={`${seg3} ${circumference}`}
        strokeDashoffset={-(seg1 + seg2)}
        transform="rotate(-90 40 40)"
        className="transition-all duration-700"
      />
      <text
        x="40"
        y="44"
        textAnchor="middle"
        className="fill-slate-900 text-[14px] font-bold"
      >
        {total}
      </text>
    </svg>
  );
}

interface AnalyticsDashboardProps {
  counts: DeskCountsDto;
  loading: boolean;
  variant: 'compact' | 'full';
  selectedStatuses: ReturnStatus[];
  selectedReason: ReturnReason | '';
  onSelectStatuses: (statuses: ReturnStatus[]) => void;
  onSelectReason: (reason: ReturnReason | '') => void;
  onOpenRequest: (requestId: string) => void;
  onOpenDeskTab?: () => void;
}

export function AnalyticsDashboard({
  counts,
  loading,
  variant,
  selectedStatuses,
  selectedReason,
  onSelectStatuses,
  onSelectReason,
  onOpenRequest,
  onOpenDeskTab,
}: AnalyticsDashboardProps) {
  const refundDollars = counts.totalRefundCents / 100;

  const reasonColors: Record<ReturnReason, string> = {
    Damaged: 'bg-rose-500',
    'Wrong Item': 'bg-orange-500',
    'Size Issue': 'bg-indigo-500',
    'Not As Described': 'bg-violet-500',
    'Changed Mind': 'bg-slate-500',
  };

  return (
    <div className="space-y-4">
      {/* 4 Animated KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div
          style={{ animationDelay: '0ms' }}
          className="animate-fade-up rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Active Returns
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {loading ? '—' : <AnimatedNumber value={counts.total} />}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            <strong className="text-amber-700 tabular-nums">
              {counts.open + counts.inReview}
            </strong>{' '}
            awaiting review or decision
          </p>
        </div>

        <div
          style={{ animationDelay: '60ms' }}
          className="animate-fade-up rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Approval Rate
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {loading ? (
              '—'
            ) : (
              <AnimatedNumber value={counts.approvalRatePct} suffix="%" />
            )}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              style={{ width: `${counts.approvalRatePct}%` }}
              className="animate-grow-x h-full rounded-full bg-emerald-500"
            />
          </div>
        </div>

        <div
          style={{ animationDelay: '120ms' }}
          className="animate-fade-up rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Avg Decision Time
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {loading ? (
              '—'
            ) : counts.avgDecisionHours !== null ? (
              <AnimatedNumber
                value={counts.avgDecisionHours}
                decimals={1}
                suffix="h"
              />
            ) : (
              '—'
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            From intake to approval or rejection
          </p>
        </div>

        <div
          style={{ animationDelay: '180ms' }}
          className="animate-fade-up rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Refund Exposure
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
              <Banknote className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {loading ? (
              '—'
            ) : (
              <AnimatedNumber value={refundDollars} decimals={2} prefix="$" />
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Across{' '}
            <strong className="text-slate-800 tabular-nums">
              {counts.resolutions.refund}
            </strong>{' '}
            approved &amp; settled refunds
          </p>
        </div>
      </div>

      {/* Charts Bento Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 14-Day Trend Area Chart */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-[#0b0f19] via-[#111827] to-[#1e293b] p-5 text-white shadow-md lg:col-span-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full bg-amber-400/15 blur-2xl"
          />
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-semibold text-white">
                  14-Day Return Inflow &amp; Approvals
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Daily ticket intake compared against approved resolutions
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectStatuses(['Open', 'In Review'])}
              className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-400/20"
            >
              View Needs Action ({counts.open + counts.inReview})
            </button>
          </div>

          <VolumeAreaChart points={counts.dailyVolume} />

          {/* Interactive Stage Strip inside Trend Hero */}
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/10 pt-3">
            {(
              [
                { status: 'Open', count: counts.open, dot: 'bg-sky-400' },
                { status: 'In Review', count: counts.inReview, dot: 'bg-amber-400' },
                { status: 'Approved', count: counts.approved, dot: 'bg-emerald-400' },
                { status: 'Rejected', count: counts.rejected, dot: 'bg-rose-400' },
                { status: 'Completed', count: counts.completed, dot: 'bg-slate-300' },
              ] as const
            ).map((stage) => {
              const active =
                selectedStatuses.length === 1 &&
                selectedStatuses[0] === stage.status;
              return (
                <button
                  key={stage.status}
                  type="button"
                  onClick={() =>
                    onSelectStatuses(active ? [] : [stage.status])
                  }
                  className={`inline-flex flex-1 min-w-[92px] items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs transition ${
                    active
                      ? 'border-amber-400 bg-white/15 text-white'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className={`h-1.5 w-1.5 rounded-full ${stage.dot}`} />
                    {stage.status}
                  </span>
                  <strong className="font-mono tabular-nums text-white">
                    {stage.count}
                  </strong>
                </button>
              );
            })}
          </div>
        </div>

        {/* Resolution Mix & Reason Intelligence */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Resolution Mix
              </h2>
              <span className="text-xs text-slate-400">Approved &amp; Settled</span>
            </div>

            <div className="mt-3 flex items-center gap-4">
              <ResolutionDonut
                refund={counts.resolutions.refund}
                replacement={counts.resolutions.replacement}
                storeCredit={counts.resolutions.storeCredit}
              />
              <div className="min-w-0 flex-1 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    Refund
                  </span>
                  <strong className="font-mono tabular-nums text-slate-900">
                    {counts.resolutions.refund}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                    Replacement
                  </span>
                  <strong className="font-mono tabular-nums text-slate-900">
                    {counts.resolutions.replacement}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-violet-500" />
                    Store Credit
                  </span>
                  <strong className="font-mono tabular-nums text-slate-900">
                    {counts.resolutions.storeCredit}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Return Reasons &amp; Refund Impact
              </span>
              {selectedReason && (
                <button
                  type="button"
                  onClick={() => onSelectReason('')}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                >
                  Clear filter
                </button>
              )}
            </div>
            <div className="space-y-2">
              {counts.refundByReason.map((item) => {
                const widthPct =
                  counts.total > 0
                    ? Math.max(6, Math.round((item.count / counts.total) * 100))
                    : 0;
                const active = selectedReason === item.reason;
                return (
                  <button
                    key={item.reason}
                    type="button"
                    onClick={() =>
                      onSelectReason(active ? '' : item.reason)
                    }
                    className={`block w-full rounded-lg px-2 py-1 text-left transition ${
                      active ? 'bg-slate-100 ring-1 ring-slate-300' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-slate-700">
                        {item.reason}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                        {item.count} ·{' '}
                        <span className="text-slate-800">
                          {formatCurrency(item.refundCents)}
                        </span>
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className={`animate-grow-x h-full rounded-full ${reasonColors[item.reason]}`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Full Analytics Mode: Stage Funnel + Recent Activity Feed */}
      {variant === 'full' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] lg:col-span-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Stage Distribution Breakdown
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Click any stage bar to inspect matching return requests
            </p>
            <div className="mt-4 space-y-3">
              {(
                [
                  { status: 'Open', count: counts.open, color: 'bg-sky-500' },
                  { status: 'In Review', count: counts.inReview, color: 'bg-amber-500' },
                  { status: 'Approved', count: counts.approved, color: 'bg-emerald-500' },
                  { status: 'Rejected', count: counts.rejected, color: 'bg-rose-500' },
                  { status: 'Completed', count: counts.completed, color: 'bg-slate-800' },
                ] as const
              ).map((row) => {
                const share =
                  counts.total > 0
                    ? Math.round((row.count / counts.total) * 100)
                    : 0;
                return (
                  <button
                    key={row.status}
                    type="button"
                    onClick={() => onSelectStatuses([row.status])}
                    className="block w-full rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-left transition hover:border-slate-300 hover:bg-white"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        {row.status}
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {row.count} ({share}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        style={{ width: `${Math.max(4, share)}%` }}
                        className={`animate-grow-x h-full rounded-full ${row.color}`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-amber-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Recent Desk Activity
                </h2>
              </div>
              {onOpenDeskTab && (
                <button
                  type="button"
                  onClick={onOpenDeskTab}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <span>Open Returns Desk</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {counts.recentActivity.length === 0 ? (
              <p className="mt-6 text-center text-xs text-slate-400">
                No recent activity recorded yet.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100">
                {counts.recentActivity.map((ev) => (
                  <li key={ev.id} className="py-2.5 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => onOpenRequest(ev.requestId)}
                      className="flex w-full items-start justify-between gap-3 rounded-xl px-2 py-1.5 text-left transition hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-mono font-bold text-slate-900">
                            {ev.reference}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-medium text-slate-700">
                            {ev.customerName}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-600">
                          {ev.summary}
                        </p>
                      </div>
                      <div className="shrink-0 text-right text-[11px] text-slate-400">
                        <p>{formatRelativeTime(ev.createdAt)}</p>
                        <p className="text-slate-500">{ev.actorName}</p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
