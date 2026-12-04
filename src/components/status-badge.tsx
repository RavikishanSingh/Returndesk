import {
  CheckCircle2,
  CircleDot,
  Clock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  formatCurrency,
  type ReturnReason,
  type ReturnResolution,
  type ReturnStatus,
} from '@/lib/domain/returns';

const STATUS_STYLE: Record<
  ReturnStatus,
  {
    badge: string;
    dot: string;
    ring: string;
  }
> = {
  Open: {
    badge: 'bg-sky-50 text-sky-800 border-sky-200',
    dot: 'bg-sky-500',
    ring: 'ring-sky-500/20',
  },
  'In Review': {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    ring: 'ring-amber-500/20',
  },
  Approved: {
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
    ring: 'ring-emerald-500/20',
  },
  Rejected: {
    badge: 'bg-rose-50 text-rose-800 border-rose-200',
    dot: 'bg-rose-500',
    ring: 'ring-rose-500/20',
  },
  Completed: {
    badge: 'bg-slate-900 text-white border-slate-900',
    dot: 'bg-emerald-400',
    ring: 'ring-slate-900/20',
  },
};

export function StatusBadge({
  status,
  size = 'sm',
}: {
  status: ReturnStatus;
  size?: 'sm' | 'md';
}) {
  const style = STATUS_STYLE[status];
  const Icon =
    status === 'Open'
      ? CircleDot
      : status === 'In Review'
        ? Clock
        : status === 'Approved'
          ? ShieldCheck
          : status === 'Rejected'
            ? XCircle
            : CheckCircle2;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap ${style.badge} ${
        size === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-xs'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

const REASON_STYLE: Record<ReturnReason, string> = {
  Damaged: 'bg-red-50 text-red-700 border-red-200/80',
  'Wrong Item': 'bg-orange-50 text-orange-700 border-orange-200/80',
  'Size Issue': 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
  'Not As Described': 'bg-purple-50 text-purple-700 border-purple-200/80',
  'Changed Mind': 'bg-slate-100 text-slate-700 border-slate-200',
};

export function ReasonBadge({ reason }: { reason: ReturnReason }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${REASON_STYLE[reason]}`}
    >
      {reason}
    </span>
  );
}

export function ResolutionSummary({
  resolution,
  refundAmountCents,
}: {
  resolution: ReturnResolution | null;
  refundAmountCents: number | null;
}) {
  if (!resolution) {
    return <span className="text-xs text-slate-400">Pending decision</span>;
  }

  if (resolution === 'Refund') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
        <span>Refund</span>
        <span className="rounded bg-emerald-100/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-900">
          {formatCurrency(refundAmountCents)}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
      {resolution}
    </span>
  );
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}
