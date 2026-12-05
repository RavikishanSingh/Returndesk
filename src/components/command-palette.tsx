'use client';

import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Command,
  Filter,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { extractErrorMessage, fetchReturnRequests } from '@/lib/api/client';
import { RETURN_STATUSES, type ReturnStatus } from '@/lib/domain/returns';
import type { ReturnRequestSummaryDto } from '@/lib/services/return-service';
import { StatusBadge } from './status-badge';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectRequest: (id: string) => void;
  onCreateNew: () => void;
  onFilterStatuses: (statuses: ReturnStatus[]) => void;
  onResetAll: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onSelectRequest,
  onCreateNew,
  onFilterStatuses,
  onResetAll,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [results, setResults] = useState<ReturnRequestSummaryDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let active = true;

    Promise.resolve().then(() => {
      if (active) {
        setLoading(true);
        setError(null);
      }
    });

    fetchReturnRequests(
      {
        search: debouncedQuery || undefined,
        page: 1,
        pageSize: 6,
      },
      controller.signal
    )
      .then((res) => {
        if (!active) return;
        setResults(res.items);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(extractErrorMessage(err).message);
        setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [open, debouncedQuery]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-[12vh] backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-700/60 bg-slate-900 text-slate-100 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-amber-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to customer, order #, or RET reference…"
            aria-label="Command palette search"
            className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
          />
          {loading ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-400" />
          ) : (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close command palette"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2.5">
          {error && (
            <p className="rounded-lg bg-rose-950/70 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          {/* Quick Actions */}
          <div className="mb-3">
            <p className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Quick Commands
            </p>
            <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCreateNew();
                }}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-200 transition hover:bg-slate-800"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-400/15 text-amber-400">
                  <Plus className="h-3.5 w-3.5" />
                </span>
                <span>Raise New Return Request</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onResetAll();
                }}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-200 transition hover:bg-slate-800"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-800 text-slate-300">
                  <RotateCcw className="h-3.5 w-3.5" />
                </span>
                <span>Reset All Desk Filters</span>
              </button>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5 px-2.5">
              {RETURN_STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    onClose();
                    onFilterStatuses([status]);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2 py-1 text-[11px] text-slate-300 transition hover:border-amber-400/50 hover:text-white"
                >
                  <Filter className="h-2.5 w-2.5 text-amber-400" />
                  <span>{status}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Live Matching Requests */}
          <div>
            <p className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              {debouncedQuery ? `Matching Requests (${results.length})` : 'Recent Requests'}
            </p>
            {results.length === 0 && !loading ? (
              <p className="px-3 py-4 text-center text-xs text-slate-400">
                No matching requests found for &ldquo;{debouncedQuery}&rdquo;.
              </p>
            ) : (
              <div className="mt-1 space-y-1">
                {results.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectRequest(item.id);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-amber-400">
                          {item.reference}
                        </span>
                        <span className="truncate text-sm font-medium text-white">
                          {item.customerName}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-400">
                        {item.orderNumber} · {item.itemName} × {item.quantity}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusBadge status={item.status} />
                      <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/60 px-4 py-2 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Command className="h-3 w-3 text-slate-500" />
            ReturnDesk Quick Search
          </span>
          <span className="font-mono text-[10px] text-slate-500">
            Ctrl/⌘K toggle · ESC close
          </span>
        </div>
      </div>
    </div>
  );
}
