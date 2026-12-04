'use client';

import { useState } from 'react';
import {
  Banknote,
  Check,
  CheckCircle2,
  CircleDot,
  Clock,
  Copy,
  RefreshCw,
  ShieldCheck,
  Ticket,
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
  }
> = {
  Open: {
    badge:
      'bg-sky-50/90 text-sky-800 border-sky-200/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]',
    dot: 'bg-sky-500',
  },
  'In Review': {
    badge:
      'bg-amber-50/90 text-amber-900 border-amber-200/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]',
    dot: 'bg-amber-500',
  },
  Approved: {
    badge:
      'bg-emerald-50/90 text-emerald-800 border-emerald-200/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]',
    dot: 'bg-emerald-500',
  },
  Rejected: {
    badge:
      'bg-rose-50/90 text-rose-800 border-rose-200/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]',
    dot: 'bg-rose-500',
  },
  Completed: {
    badge: 'bg-slate-900 text-white border-slate-900 shadow-xs',
    dot: 'bg-emerald-400',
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
  Damaged: 'bg-rose-50/80 text-rose-700 border-rose-200/80',
  'Wrong Item': 'bg-orange-50/80 text-orange-800 border-orange-200/80',
  'Size Issue': 'bg-indigo-50/80 text-indigo-700 border-indigo-200/80',
  'Not As Described': 'bg-violet-50/80 text-violet-800 border-violet-200/80',
  'Changed Mind': 'bg-slate-100 text-slate-700 border-slate-200/90',
};

export function ReasonBadge({ reason }: { reason: ReturnReason }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${REASON_STYLE[reason]}`}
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
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
        Pending decision
      </span>
    );
  }

  if (resolution === 'Refund') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 text-xs font-medium text-emerald-900">
        <Banknote className="h-3.5 w-3.5 text-emerald-600" />
        <span>Refund</span>
        <span className="font-mono font-semibold tabular-nums text-emerald-950">
          {formatCurrency(refundAmountCents)}
        </span>
      </span>
    );
  }

  if (resolution === 'Replacement') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50/80 px-2 py-0.5 text-xs font-medium text-sky-900">
        <RefreshCw className="h-3 w-3 text-sky-600" />
        <span>Replacement</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-violet-200 bg-violet-50/80 px-2 py-0.5 text-xs font-medium text-violet-900">
      <Ticket className="h-3 w-3 text-violet-600" />
      <span>Store Credit</span>
    </span>
  );
}

const AVATAR_TONES = [
  'bg-sky-100 text-sky-800 border-sky-200',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-emerald-100 text-emerald-800 border-emerald-200',
  'bg-indigo-100 text-indigo-800 border-indigo-200',
  'bg-rose-100 text-rose-800 border-rose-200',
  'bg-violet-100 text-violet-800 border-violet-200',
];

export function CustomerAvatar({
  name,
  size = 'sm',
}: {
  name: string;
  size?: 'sm' | 'md';
}) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : (parts[0]?.slice(0, 2) ?? 'RD').toUpperCase();
  const hash = name
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const tone = AVATAR_TONES[hash % AVATAR_TONES.length];

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full border font-semibold ${tone} ${
        size === 'md' ? 'h-9 w-9 text-xs' : 'h-7 w-7 text-[11px]'
      }`}
    >
      {initials}
    </span>
  );
}

export function CopyReferenceButton({ reference }: { reference: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      title={`Copy ${reference}`}
      aria-label={`Copy reference ${reference}`}
      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-white hover:text-slate-900"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-emerald-600" />
          <span className="text-emerald-700">Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" />
          <span>Copy</span>
        </>
      )}
    </button>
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

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatShortDate(iso);
}
