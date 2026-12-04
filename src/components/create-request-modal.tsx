'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, Sparkles, X } from 'lucide-react';
import {
  createReturnRequestApi,
  extractErrorMessage,
} from '@/lib/api/client';
import {
  RETURN_REASONS,
  type ReturnReason,
} from '@/lib/domain/returns';
import type { ReturnRequestDetailDto } from '@/lib/services/return-service';

interface CreateRequestModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (created: ReturnRequestDetailDto) => void;
}

export function CreateRequestModal({
  open,
  onClose,
  onCreated,
}: CreateRequestModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemSku, setItemSku] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState<ReturnReason>('Damaged');
  const [issueDescription, setIssueDescription] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  function resetForm() {
    setCustomerName('');
    setCustomerEmail('');
    setCustomerPhone('');
    setOrderNumber('');
    setItemName('');
    setItemSku('');
    setQuantity('1');
    setReason('Damaged');
    setIssueDescription('');
    setError(null);
  }

  function handleClose() {
    if (submitting) return;
    setError(null);
    onClose();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedQty = Number(quantity);
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      setError({
        code: 'CLIENT_VALIDATION',
        message: 'Quantity must be a whole number of at least 1.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const created = await createReturnRequestApi({
        customerName,
        customerEmail,
        customerPhone: customerPhone.trim() || null,
        orderNumber,
        itemName,
        itemSku: itemSku.trim() || null,
        quantity: parsedQty,
        reason,
        issueDescription: issueDescription.trim() || null,
      });
      resetForm();
      onCreated(created);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-request-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-w-xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200/80 bg-white/95 px-5 py-4 backdrop-blur-md">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <h2
                id="create-request-title"
                className="text-base font-semibold text-slate-900"
              >
                Raise Return Request
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Starts in <strong>Open</strong> status with a system-generated{' '}
              <span className="font-mono">RET-XXXX</span> reference.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div className="min-w-0">
                <p className="font-medium">{error.message}</p>
                {error.code && (
                  <p className="mt-0.5 font-mono text-[11px] text-rose-600">
                    Code: {error.code}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="cr-customer-name"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Customer Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="cr-customer-name"
                type="text"
                required
                autoFocus
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Ananya Sharma"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label
                htmlFor="cr-customer-email"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Customer Email <span className="text-rose-500">*</span>
              </label>
              <input
                id="cr-customer-email"
                type="email"
                required
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="ananya@example.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label
                htmlFor="cr-customer-phone"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Phone (Optional)
              </label>
              <input
                id="cr-customer-phone"
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+1 (555) 234-5678"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label
                htmlFor="cr-order-number"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Order Number <span className="text-rose-500">*</span>
              </label>
              <input
                id="cr-order-number"
                type="text"
                required
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="e.g. ORD-4812"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label
                htmlFor="cr-item-sku"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Item SKU (Optional)
              </label>
              <input
                id="cr-item-sku"
                type="text"
                value={itemSku}
                onChange={(e) => setItemSku(e.target.value)}
                placeholder="e.g. FR-LUM-01"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="cr-item-name"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Item Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="cr-item-name"
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g. Ergonomic Lumbar Cushion"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label
                htmlFor="cr-quantity"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Units to Return <span className="text-rose-500">*</span>
              </label>
              <input
                id="cr-quantity"
                type="number"
                min={1}
                max={1000}
                step={1}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label
                htmlFor="cr-reason"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Return Reason <span className="text-rose-500">*</span>
              </label>
              <select
                id="cr-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value as ReturnReason)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              >
                {RETURN_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="cr-description"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Customer Complaint / Details (Optional)
              </label>
              <textarea
                id="cr-description"
                rows={3}
                value={issueDescription}
                onChange={(e) => setIssueDescription(e.target.value)}
                placeholder="Context shared by the customer (e.g. outer box dented on delivery, zipper broken)."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? 'Creating…' : 'Create Return Request'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
