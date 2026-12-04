'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Loader2,
  Lock,
  MessageSquarePlus,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  addReturnNoteApi,
  extractErrorMessage,
  fetchReturnRequest,
  removeReturnRequestApi,
  transitionReturnRequestApi,
  updateReturnRequestApi,
} from '@/lib/api/client';
import {
  RETURN_REASONS,
  RETURN_RESOLUTIONS,
  type ReturnReason,
  type ReturnResolution,
  type ReturnStatus,
} from '@/lib/domain/returns';
import type { ReturnRequestDetailDto } from '@/lib/services/return-service';
import {
  formatDateTime,
  ReasonBadge,
  ResolutionSummary,
  StatusBadge,
} from './status-badge';

interface RequestDetailViewProps {
  requestId: string;
}

const STEPPER_STEPS: ReturnStatus[] = ['Open', 'In Review', 'Approved', 'Completed'];

export function RequestDetailView({ requestId }: RequestDetailViewProps) {
  const router = useRouter();
  const [request, setRequest] = useState<ReturnRequestDetailDto | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [loadError, setLoadError] = useState<{
    code?: string;
    message: string;
  } | null>(null);
  const [actionError, setActionError] = useState<{
    code?: string;
    message: string;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Edit mode state (only available when request.canEdit is true)
  const [isEditing, setIsEditing] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    orderNumber: '',
    itemName: '',
    itemSku: '',
    quantity: '1',
    reason: 'Damaged' as ReturnReason,
    issueDescription: '',
  });

  // Transition state
  const [transitionBusy, setTransitionBusy] = useState(false);
  const [approvalResolution, setApprovalResolution] =
    useState<ReturnResolution>('Refund');
  const [refundAmount, setRefundAmount] = useState('');
  const [transitionNote, setTransitionNote] = useState('');

  // Note state
  const [noteAuthor, setNoteAuthor] = useState('Support Agent');
  const [noteBody, setNoteBody] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);

  // Removal confirmation state
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removeBusy, setRemoveBusy] = useState(false);

  const hydrateEditForm = useCallback((detail: ReturnRequestDetailDto) => {
    setEditForm({
      customerName: detail.customerName,
      customerEmail: detail.customerEmail,
      customerPhone: detail.customerPhone ?? '',
      orderNumber: detail.orderNumber,
      itemName: detail.itemName,
      itemSku: detail.itemSku ?? '',
      quantity: String(detail.quantity),
      reason: detail.reason,
      issueDescription: detail.issueDescription ?? '',
    });
  }, []);

  const retryLoadDetail = useCallback(async () => {
    setRetrying(true);
    setLoadError(null);
    try {
      const detail = await fetchReturnRequest(requestId);
      setRequest(detail);
      hydrateEditForm(detail);
    } catch (err) {
      setLoadError(extractErrorMessage(err));
    } finally {
      setRetrying(false);
    }
  }, [requestId, hydrateEditForm]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetchReturnRequest(requestId, controller.signal)
      .then((detail) => {
        if (!active) return;
        setLoadError(null);
        setRequest(detail);
        hydrateEditForm(detail);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLoadError(extractErrorMessage(err));
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [requestId, hydrateEditForm]);

  const loading = retrying || (request === null && loadError === null);

  async function handleSaveDetails(e: FormEvent) {
    e.preventDefault();
    if (!request) return;

    setActionError(null);
    setNotice(null);

    const parsedQty = Number(editForm.quantity);
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      setActionError({
        code: 'CLIENT_VALIDATION',
        message: 'Quantity must be a whole number of at least 1.',
      });
      return;
    }

    setEditSaving(true);
    try {
      const updated = await updateReturnRequestApi(request.id, {
        customerName: editForm.customerName,
        customerEmail: editForm.customerEmail,
        customerPhone: editForm.customerPhone.trim() || null,
        orderNumber: editForm.orderNumber,
        itemName: editForm.itemName,
        itemSku: editForm.itemSku.trim() || null,
        quantity: parsedQty,
        reason: editForm.reason,
        issueDescription: editForm.issueDescription.trim() || null,
      });
      setRequest(updated);
      hydrateEditForm(updated);
      setIsEditing(false);
      setNotice('Request details updated.');
    } catch (err) {
      setActionError(extractErrorMessage(err));
    } finally {
      setEditSaving(false);
    }
  }

  async function handleTransition(
    toStatus: ReturnStatus,
    options?: { withResolution?: boolean }
  ) {
    if (!request) return;
    setActionError(null);
    setNotice(null);

    let parsedRefund: number | undefined;
    if (options?.withResolution && approvalResolution === 'Refund') {
      parsedRefund = Number(refundAmount);
      if (!Number.isFinite(parsedRefund) || parsedRefund <= 0) {
        setActionError({
          code: 'REFUND_AMOUNT_REQUIRED',
          message: 'Enter a refund amount greater than 0 before approving.',
        });
        return;
      }
    }

    setTransitionBusy(true);
    try {
      const updated = await transitionReturnRequestApi(request.id, {
        toStatus,
        ...(options?.withResolution
          ? {
              resolution: approvalResolution,
              refundAmount:
                approvalResolution === 'Refund' ? parsedRefund : undefined,
            }
          : {}),
        ...(transitionNote.trim() ? { note: transitionNote.trim() } : {}),
      });
      setRequest(updated);
      hydrateEditForm(updated);
      setIsEditing(false);
      setTransitionNote('');
      setRefundAmount('');
      setConfirmRemove(false);
      setNotice(`Status updated to ${updated.status}.`);
    } catch (err) {
      setActionError(extractErrorMessage(err));
    } finally {
      setTransitionBusy(false);
    }
  }

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    if (!request) return;
    setActionError(null);
    setNotice(null);

    const body = noteBody.trim();
    if (!body) {
      setActionError({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a note before submitting.',
      });
      return;
    }

    setNoteBusy(true);
    try {
      const result = await addReturnNoteApi(request.id, {
        authorName: noteAuthor.trim() || 'Support Agent',
        body,
      });
      setRequest(result.request);
      setNoteBody('');
      setNotice('Note added.');
    } catch (err) {
      setActionError(extractErrorMessage(err));
    } finally {
      setNoteBusy(false);
    }
  }

  async function handleRemove() {
    if (!request) return;
    setActionError(null);
    setRemoveBusy(true);
    try {
      const res = await removeReturnRequestApi(request.id);
      router.push(`/?removed=${encodeURIComponent(res.reference)}`);
    } catch (err) {
      setActionError(extractErrorMessage(err));
      setRemoveBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
          <div className="h-5 w-40 animate-pulse rounded bg-slate-200" />
          <div className="h-24 animate-pulse rounded-xl bg-white p-6 shadow-2xs" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="h-72 animate-pulse rounded-xl bg-white lg:col-span-2" />
            <div className="h-72 animate-pulse rounded-xl bg-white" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !request) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-12 sm:px-6">
        <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="mt-3 text-lg font-semibold text-slate-900">
            Return request unavailable
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {loadError?.message ??
              'This request may not exist or may have been taken off the desk.'}
          </p>
          {loadError?.code && (
            <p className="mt-1 font-mono text-xs text-rose-600">
              Code: {loadError.code}
            </p>
          )}
          <div className="mt-6 flex justify-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to ReturnDesk
            </Link>
            <button
              type="button"
              onClick={() => void retryLoadDetail()}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to ReturnDesk
            </Link>
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                {request.reference}
              </h1>
              <StatusBadge status={request.status} size="md" />
              <ReasonBadge reason={request.reason} />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Opened {formatDateTime(request.createdAt)} · Last updated{' '}
              {formatDateTime(request.updatedAt)}
            </p>
          </div>

          <div className="flex flex-col items-start rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 sm:items-end">
            <span className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
              Resolution
            </span>
            <div className="mt-0.5">
              <ResolutionSummary
                resolution={request.resolution}
                refundAmountCents={request.refundAmountCents}
              />
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6">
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

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Left Column: Customer/Item Details + Append-Only Notes */}
          <div className="space-y-5 lg:col-span-2">
            {/* Customer & Order Details Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Customer &amp; Item Details
                  </h2>
                  <p className="text-xs text-slate-500">
                    {request.canEdit
                      ? 'Editable while request is Open or In Review.'
                      : `Locked because request has reached ${request.status}.`}
                  </p>
                </div>

                {request.canEdit ? (
                  !isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        hydrateEditForm(request);
                        setIsEditing(true);
                        setActionError(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit Details
                    </button>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                    <Lock className="h-3.5 w-3.5" />
                    Details Locked
                  </span>
                )}
              </div>

              {isEditing && request.canEdit ? (
                <form onSubmit={handleSaveDetails} className="mt-4 space-y-4">
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="edit-customer-name"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Customer Name
                      </label>
                      <input
                        id="edit-customer-name"
                        type="text"
                        required
                        value={editForm.customerName}
                        onChange={(e) =>
                          setEditForm((f) => ({
                            ...f,
                            customerName: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="edit-customer-email"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Customer Email
                      </label>
                      <input
                        id="edit-customer-email"
                        type="email"
                        required
                        value={editForm.customerEmail}
                        onChange={(e) =>
                          setEditForm((f) => ({
                            ...f,
                            customerEmail: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="edit-customer-phone"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Phone (Optional)
                      </label>
                      <input
                        id="edit-customer-phone"
                        type="tel"
                        value={editForm.customerPhone}
                        onChange={(e) =>
                          setEditForm((f) => ({
                            ...f,
                            customerPhone: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="edit-order-number"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Order Number
                      </label>
                      <input
                        id="edit-order-number"
                        type="text"
                        required
                        value={editForm.orderNumber}
                        onChange={(e) =>
                          setEditForm((f) => ({
                            ...f,
                            orderNumber: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="edit-item-sku"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Item SKU (Optional)
                      </label>
                      <input
                        id="edit-item-sku"
                        type="text"
                        value={editForm.itemSku}
                        onChange={(e) =>
                          setEditForm((f) => ({ ...f, itemSku: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="edit-item-name"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Item Name
                      </label>
                      <input
                        id="edit-item-name"
                        type="text"
                        required
                        value={editForm.itemName}
                        onChange={(e) =>
                          setEditForm((f) => ({ ...f, itemName: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="edit-quantity"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Units
                      </label>
                      <input
                        id="edit-quantity"
                        type="number"
                        min={1}
                        max={1000}
                        step={1}
                        required
                        value={editForm.quantity}
                        onChange={(e) =>
                          setEditForm((f) => ({ ...f, quantity: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="edit-reason"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Return Reason
                      </label>
                      <select
                        id="edit-reason"
                        value={editForm.reason}
                        onChange={(e) =>
                          setEditForm((f) => ({
                            ...f,
                            reason: e.target.value as ReturnReason,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                        htmlFor="edit-issue-description"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Issue Details
                      </label>
                      <textarea
                        id="edit-issue-description"
                        rows={3}
                        value={editForm.issueDescription}
                        onChange={(e) =>
                          setEditForm((f) => ({
                            ...f,
                            issueDescription: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditing(false);
                        hydrateEditForm(request);
                      }}
                      disabled={editSaving}
                      className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={editSaving}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {editSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Save Changes
                    </button>
                  </div>
                </form>
              ) : (
                <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Customer</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {request.customerName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Contact</dt>
                    <dd className="mt-0.5 break-all text-slate-800">
                      {request.customerEmail}
                      {request.customerPhone && (
                        <span className="block text-xs text-slate-500">
                          {request.customerPhone}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Order #</dt>
                    <dd className="mt-0.5 font-mono text-slate-900">
                      {request.orderNumber}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">
                      Item &amp; Units
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {request.itemName} × {request.quantity}
                      {request.itemSku && (
                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-normal text-slate-600">
                          {request.itemSku}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium text-slate-500">
                      Customer Issue Details
                    </dt>
                    <dd className="mt-1 rounded-lg bg-slate-50 px-3.5 py-2.5 text-sm whitespace-pre-wrap text-slate-700">
                      {request.issueDescription || 'No additional description recorded.'}
                    </dd>
                  </div>
                </dl>
              )}
            </section>

            {/* Append-Only Agent Notes Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Agent Notes ({request.notes.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Chronological &amp; append-only. Notes can be added at any stage and are never edited or deleted.
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                {request.notes.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
                    No notes written on this request yet.
                  </p>
                ) : (
                  <ol className="space-y-3">
                    {request.notes.map((note, idx) => (
                      <li
                        key={note.id}
                        className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-800">
                            #{idx + 1} · {note.authorName}
                          </span>
                          <time className="text-slate-500">
                            {formatDateTime(note.createdAt)}
                          </time>
                        </div>
                        <p className="mt-1.5 text-sm whitespace-pre-wrap text-slate-700">
                          {note.body}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}

                <form
                  onSubmit={handleAddNote}
                  className="mt-4 space-y-3 border-t border-slate-100 pt-4"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="note-author"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Agent Name
                      </label>
                      <input
                        id="note-author"
                        type="text"
                        value={noteAuthor}
                        onChange={(e) => setNoteAuthor(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="note-body"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Add Note
                      </label>
                      <textarea
                        id="note-body"
                        rows={2}
                        value={noteBody}
                        onChange={(e) => setNoteBody(e.target.value)}
                        placeholder="Record inspection findings, customer call summary, or carrier update…"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={noteBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {noteBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                      )}
                      <span>Append Note</span>
                    </button>
                  </div>
                </form>
              </div>
            </section>
          </div>

          {/* Right Column: Lifecycle Actions + Audit Timeline */}
          <div className="space-y-5">
            {/* Lifecycle & Legal Actions Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <h2 className="text-base font-semibold text-slate-900">
                Workflow &amp; Actions
              </h2>

              {/* Visual Stepper */}
              <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-1 text-[11px] font-medium">
                  {STEPPER_STEPS.map((step, i) => {
                    const displayLabel =
                      request.status === 'Rejected' && step === 'Approved'
                        ? 'Rejected'
                        : step;
                    const isCurrent =
                      request.status === step ||
                      (request.status === 'Rejected' && step === 'Approved');
                    const isRejectedStop =
                      request.status === 'Rejected' && step === 'Completed';
                    return (
                      <div key={step} className="flex flex-1 items-center gap-1">
                        <span
                          className={`w-full truncate rounded px-1.5 py-1 text-center ${
                            isCurrent
                              ? request.status === 'Rejected'
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-900 text-white'
                              : isRejectedStop
                                ? 'bg-slate-100 text-slate-300 line-through'
                                : 'bg-white text-slate-500 border border-slate-200'
                          }`}
                        >
                          {i + 1}. {displayLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Legal Transitions Only */}
              <div className="mt-4 space-y-4">
                {request.allowedTransitions.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                    <p className="font-semibold text-slate-800">
                      Final status reached ({request.status})
                    </p>
                    <p className="mt-1">
                      No further status transitions are permitted. You can still append notes below.
                    </p>
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="transition-note"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Transition Note (Optional)
                      </label>
                      <input
                        id="transition-note"
                        type="text"
                        value={transitionNote}
                        onChange={(e) => setTransitionNote(e.target.value)}
                        placeholder="Optional note saved with status change"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>

                    {request.allowedTransitions.includes('In Review') && (
                      <button
                        type="button"
                        disabled={transitionBusy}
                        onClick={() => void handleTransition('In Review')}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-60"
                      >
                        {transitionBusy && (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        )}
                        Move to In Review
                      </button>
                    )}

                    {request.allowedTransitions.includes('Approved') && (
                      <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
                        <p className="text-xs font-semibold text-emerald-950">
                          Approve Request
                        </p>
                        <div>
                          <label
                            htmlFor="approval-resolution"
                            className="mb-1 block text-xs font-medium text-emerald-900"
                          >
                            Resolution <span className="text-rose-600">*</span>
                          </label>
                          <select
                            id="approval-resolution"
                            value={approvalResolution}
                            onChange={(e) => {
                              const next = e.target.value as ReturnResolution;
                              setApprovalResolution(next);
                              if (next !== 'Refund') setRefundAmount('');
                            }}
                            className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm text-slate-900"
                          >
                            {RETURN_RESOLUTIONS.map((res) => (
                              <option key={res} value={res}>
                                {res}
                              </option>
                            ))}
                          </select>
                        </div>

                        {approvalResolution === 'Refund' && (
                          <div>
                            <label
                              htmlFor="refund-amount"
                              className="mb-1 block text-xs font-medium text-emerald-900"
                            >
                              Refund Amount (USD) <span className="text-rose-600">*</span>
                            </label>
                            <input
                              id="refund-amount"
                              type="number"
                              min="0.01"
                              step="0.01"
                              value={refundAmount}
                              onChange={(e) => setRefundAmount(e.target.value)}
                              placeholder="e.g. 49.99"
                              className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900"
                            />
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={transitionBusy}
                          onClick={() =>
                            void handleTransition('Approved', {
                              withResolution: true,
                            })
                          }
                          className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                        >
                          {transitionBusy && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          Approve ({approvalResolution})
                        </button>
                      </div>
                    )}

                    {request.allowedTransitions.includes('Rejected') && (
                      <button
                        type="button"
                        disabled={transitionBusy}
                        onClick={() => void handleTransition('Rejected')}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-60"
                      >
                        Reject Request
                      </button>
                    )}

                    {request.allowedTransitions.includes('Completed') && (
                      <button
                        type="button"
                        disabled={transitionBusy}
                        onClick={() => void handleTransition('Completed')}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        {transitionBusy && (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        )}
                        Mark as Completed
                      </button>
                    )}
                  </>
                )}
              </div>

              {/* Removal Section (Rule 5: Only Open or Rejected) */}
              <div className="mt-5 border-t border-slate-200 pt-4">
                {request.canRemove ? (
                  !confirmRemove ? (
                    <button
                      type="button"
                      onClick={() => setConfirmRemove(true)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Take Request Off Desk
                    </button>
                  ) : (
                    <div className="space-y-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                      <p className="font-medium">
                        Take {request.reference} off the active desk?
                      </p>
                      <p className="text-rose-700">
                        It will no longer appear in lists or be fetchable, while its audit record remains preserved in PostgreSQL.
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={removeBusy}
                          onClick={() => void handleRemove()}
                          className="flex-1 rounded-md bg-rose-700 px-3 py-1.5 font-medium text-white hover:bg-rose-800 disabled:opacity-50"
                        >
                          {removeBusy ? 'Removing…' : 'Confirm Remove'}
                        </button>
                        <button
                          type="button"
                          disabled={removeBusy}
                          onClick={() => setConfirmRemove(false)}
                          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )
                ) : (
                  <p className="text-xs text-slate-500">
                    Taking off the desk is only permitted when status is{' '}
                    <strong>Open</strong> or <strong>Rejected</strong>.
                  </p>
                )}
              </div>
            </section>

            {/* Audit / Status Timeline Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <History className="h-4 w-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Status &amp; Audit Timeline
                </h2>
              </div>

              <ol className="mt-4 space-y-3.5">
                {request.events.map((ev) => (
                  <li key={ev.id} className="relative pl-5 text-xs">
                    <span
                      className="absolute top-1.5 left-0 h-2 w-2 rounded-full bg-slate-400"
                      aria-hidden="true"
                    />
                    <p className="font-medium text-slate-800">{ev.summary}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Clock className="h-3 w-3" />
                      <span>{formatDateTime(ev.createdAt)}</span>
                      <span>·</span>
                      <span>{ev.actorName}</span>
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
