'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Loader2,
  Lock,
  Mail,
  MessageSquarePlus,
  Package,
  Phone,
  RefreshCw,
  ShieldAlert,
  Ticket,
  Trash2,
  X,
  XCircle,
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
  CopyReferenceButton,
  CustomerAvatar,
  formatDateTime,
  formatRelativeTime,
  ReasonBadge,
  ResolutionSummary,
  StatusBadge,
} from './status-badge';

interface RequestWorkspaceProps {
  requestId: string;
  mode: 'page' | 'drawer' | 'split';
  defaultAgentName?: string;
  onCloseDrawer?: () => void;
  onMutated?: (updated: ReturnRequestDetailDto) => void;
  onRemoved?: (removed: { reference: string; id: string }) => void;
}

const PIPELINE_STEPS: ReturnStatus[] = ['Open', 'In Review', 'Approved', 'Completed'];

function getStepIndex(status: ReturnStatus): number {
  if (status === 'Open') return 0;
  if (status === 'In Review') return 1;
  if (status === 'Approved' || status === 'Rejected') return 2;
  return 3;
}

export function RequestWorkspace({
  requestId,
  mode,
  defaultAgentName = 'Support Agent',
  onCloseDrawer,
  onMutated,
  onRemoved,
}: RequestWorkspaceProps) {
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

  const [transitionBusy, setTransitionBusy] = useState(false);
  const [approvalResolution, setApprovalResolution] =
    useState<ReturnResolution>('Refund');
  const [refundAmount, setRefundAmount] = useState('');
  const [transitionNote, setTransitionNote] = useState('');

  const [noteAuthor, setNoteAuthor] = useState(defaultAgentName);
  const [noteBody, setNoteBody] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);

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
      onMutated?.(updated);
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
        actorName: defaultAgentName,
      });
      setRequest(updated);
      hydrateEditForm(updated);
      setIsEditing(false);
      setTransitionNote('');
      setRefundAmount('');
      setConfirmRemove(false);
      setNotice(`Status updated to ${updated.status}.`);
      onMutated?.(updated);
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
      setNotice('Note appended.');
      onMutated?.(result.request);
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
      onRemoved?.({ reference: res.reference, id: res.id });
    } catch (err) {
      setActionError(extractErrorMessage(err));
      setRemoveBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4 p-5">
        <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
        <div className="h-56 animate-pulse rounded-2xl bg-slate-100" />
        <div className="h-44 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    );
  }

  if (loadError || !request) {
    return (
      <div className="p-6">
        <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-xs">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            Return request unavailable
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            {loadError?.message ??
              'This request may not exist or may have been taken off the desk.'}
          </p>
          {loadError?.code && (
            <p className="mt-1 font-mono text-xs text-rose-600">
              Code: {loadError.code}
            </p>
          )}
          <div className="mt-5 flex justify-center gap-2">
            {mode === 'page' ? (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to ReturnDesk
              </Link>
            ) : (
              <button
                type="button"
                onClick={onCloseDrawer}
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white"
              >
                Close
              </button>
            )}
            <button
              type="button"
              onClick={() => void retryLoadDetail()}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentIdx = getStepIndex(request.status);

  return (
    <div className="space-y-5">
      {/* Sticky Top Header */}
      <div
        className={
          mode === 'drawer'
            ? 'sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 px-5 py-4 backdrop-blur-md'
            : mode === 'split'
              ? 'border-b border-slate-200/80 bg-white px-5 py-4'
              : 'border-b border-slate-800 bg-[#0b0f19] text-white'
        }
      >
        <div
          className={
            mode === 'page'
              ? 'mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6'
              : 'flex flex-col gap-3'
          }
        >
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              {mode === 'page' ? (
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to ReturnDesk
                </Link>
              ) : (
                <Link
                  href={`/requests/${request.id}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition hover:text-slate-900"
                >
                  <span>Open full page</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              )}

              {mode === 'drawer' && onCloseDrawer && (
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  aria-label="Close inspector"
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <h1
                className={`font-mono text-xl font-bold tracking-tight sm:text-2xl ${
                  mode === 'page' ? 'text-white' : 'text-slate-900'
                }`}
              >
                {request.reference}
              </h1>
              <CopyReferenceButton reference={request.reference} />
              <StatusBadge status={request.status} size="md" />
              <ReasonBadge reason={request.reason} />
            </div>

            <p
              className={`mt-1 text-xs ${
                mode === 'page' ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Opened {formatDateTime(request.createdAt)} · Updated{' '}
              {formatRelativeTime(request.updatedAt)}
            </p>
          </div>

          <div
            className={
              mode === 'drawer' || mode === 'split'
                ? 'flex items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2.5'
                : 'flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-slate-900/90 px-4 py-2.5 sm:flex-col sm:items-end sm:gap-1'
            }
          >
            <span
              className={`text-[11px] font-semibold tracking-wider uppercase ${
                mode === 'page' ? 'text-slate-400' : 'text-slate-400'
              }`}
            >
              Resolution
            </span>
            <ResolutionSummary
              resolution={request.resolution}
              refundAmountCents={request.refundAmountCents}
            />
          </div>
        </div>
      </div>

      <div
        className={
          mode === 'page'
            ? 'mx-auto max-w-6xl space-y-5 px-4 pb-10 sm:px-6'
            : mode === 'split'
              ? 'space-y-5 p-5'
              : 'space-y-5 px-5 pb-8'
        }
      >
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

        {/* Connected Visual Lifecycle Pipeline */}
        <section
          aria-label="Lifecycle progress"
          className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-5"
        >
          <div className="grid grid-cols-4 gap-2">
            {PIPELINE_STEPS.map((step, idx) => {
              const isRejectedBranch = request.status === 'Rejected';
              const label =
                isRejectedBranch && step === 'Approved' ? 'Rejected' : step;
              const isReached =
                !isRejectedBranch
                  ? idx <= currentIdx
                  : idx <= 2;
              const isCurrent =
                isRejectedBranch ? idx === 2 : idx === currentIdx;
              const isSkipped = isRejectedBranch && idx === 3;

              return (
                <div key={step} className="relative flex flex-col items-center text-center">
                  {idx > 0 && (
                    <div
                      aria-hidden="true"
                      className={`absolute top-3.5 right-1/2 -z-0 h-0.5 w-full ${
                        isSkipped
                          ? 'bg-slate-100'
                          : isReached
                            ? isRejectedBranch && idx === 2
                              ? 'bg-rose-400'
                              : 'bg-slate-900'
                            : 'bg-slate-200'
                      }`}
                    />
                  )}
                  <div
                    className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold transition ${
                      isSkipped
                        ? 'border-slate-200 bg-slate-50 text-slate-300'
                        : isCurrent && isRejectedBranch
                          ? 'border-rose-600 bg-rose-600 text-white ring-4 ring-rose-100'
                          : isCurrent
                            ? 'border-slate-900 bg-slate-900 text-white ring-4 ring-slate-900/10'
                            : isReached
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-300 bg-white text-slate-400'
                    }`}
                  >
                    {isSkipped ? (
                      <X className="h-3.5 w-3.5" />
                    ) : isCurrent && isRejectedBranch ? (
                      <XCircle className="h-3.5 w-3.5" />
                    ) : isReached && !isCurrent ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      idx + 1
                    )}
                  </div>
                  <span
                    className={`mt-1.5 text-[11px] font-medium leading-tight ${
                      isSkipped
                        ? 'text-slate-300 line-through'
                        : isCurrent && isRejectedBranch
                          ? 'font-semibold text-rose-700'
                          : isCurrent
                            ? 'font-semibold text-slate-900'
                            : isReached
                              ? 'text-slate-700'
                              : 'text-slate-400'
                    }`}
                  >
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <div
          className={
            mode === 'page'
              ? 'grid grid-cols-1 gap-5 lg:grid-cols-3'
              : 'space-y-5'
          }
        >
          {/* Main Details + Notes */}
          <div className={mode === 'page' ? 'space-y-5 lg:col-span-2' : 'space-y-5'}>
            {/* Customer & Order Card */}
            <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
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
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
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
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                      className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={editSaving}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {editSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Save Changes
                    </button>
                  </div>
                </form>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
                      <CustomerAvatar name={request.customerName} size="md" />
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-semibold text-slate-900">
                          {request.customerName}
                        </p>
                        <a
                          href={`mailto:${request.customerEmail}`}
                          className="flex items-center gap-1.5 truncate text-xs text-slate-600 hover:text-slate-900"
                        >
                          <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate">{request.customerEmail}</span>
                        </a>
                        {request.customerPhone && (
                          <a
                            href={`tel:${request.customerPhone}`}
                            className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900"
                          >
                            <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>{request.customerPhone}</span>
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600">
                        <Package className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-semibold text-slate-900">
                          {request.itemName}{' '}
                          <span className="font-normal whitespace-nowrap text-slate-500">
                            × {request.quantity}
                          </span>
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700 ring-1 ring-slate-200">
                            {request.orderNumber}
                          </span>
                          {request.itemSku && (
                            <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                              {request.itemSku}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Customer Issue Summary
                    </p>
                    <p className="mt-1.5 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-sm whitespace-pre-wrap text-slate-700">
                      {request.issueDescription || 'No additional description recorded.'}
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* Append-Only Agent Notes */}
            <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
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

              <div className="mt-4 space-y-4">
                {request.notes.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
                    No notes written on this request yet.
                  </p>
                ) : (
                  <ol className="space-y-3">
                    {request.notes.map((note, idx) => (
                      <li
                        key={note.id}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <CustomerAvatar name={note.authorName} />
                            <span className="font-semibold text-slate-800">
                              #{idx + 1} · {note.authorName}
                            </span>
                          </div>
                          <time className="text-slate-500">
                            {formatDateTime(note.createdAt)}
                          </time>
                        </div>
                        <p className="mt-2 pl-9 text-sm whitespace-pre-wrap text-slate-700">
                          {note.body}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}

                <form
                  onSubmit={handleAddNote}
                  className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor={`note-author-${mode}`}
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Agent Name
                      </label>
                      <input
                        id={`note-author-${mode}`}
                        type="text"
                        value={noteAuthor}
                        onChange={(e) => setNoteAuthor(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`note-body-${mode}`}
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Add Note
                      </label>
                      <textarea
                        id={`note-body-${mode}`}
                        rows={2}
                        value={noteBody}
                        onChange={(e) => setNoteBody(e.target.value)}
                        placeholder="Record inspection findings, customer call summary, or carrier update…"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={noteBusy}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-slate-800 disabled:opacity-60"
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

          {/* Workflow Actions + Audit Timeline */}
          <div className="space-y-5">
            <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <h2 className="text-base font-semibold text-slate-900">
                Workflow &amp; Actions
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Only transitions legal from {request.status} are available.
              </p>

              <div className="mt-4 space-y-4">
                {request.allowedTransitions.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                    <p className="font-semibold text-slate-800">
                      Final status reached ({request.status})
                    </p>
                    <p className="mt-1">
                      No further status transitions are permitted. Notes can still be appended at any time.
                    </p>
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor={`transition-note-${mode}`}
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Transition Note (Optional)
                      </label>
                      <input
                        id={`transition-note-${mode}`}
                        type="text"
                        value={transitionNote}
                        onChange={(e) => setTransitionNote(e.target.value)}
                        placeholder="Optional note saved with status change"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    {request.allowedTransitions.includes('In Review') && (
                      <button
                        type="button"
                        disabled={transitionBusy}
                        onClick={() => void handleTransition('In Review')}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-medium text-white shadow-2xs transition hover:bg-amber-700 disabled:opacity-60"
                      >
                        {transitionBusy && (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        )}
                        Move to In Review
                      </button>
                    )}

                    {request.allowedTransitions.includes('Approved') && (
                      <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                        <p className="text-xs font-semibold text-emerald-950">
                          Approve Request
                        </p>

                        <div>
                          <label
                            htmlFor={`approval-resolution-${mode}`}
                            className="mb-1.5 block text-xs font-medium text-emerald-900"
                          >
                            Resolution <span className="text-rose-600">*</span>
                          </label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {RETURN_RESOLUTIONS.map((res) => {
                              const active = approvalResolution === res;
                              const Icon =
                                res === 'Refund'
                                  ? Banknote
                                  : res === 'Replacement'
                                    ? RefreshCw
                                    : Ticket;
                              return (
                                <button
                                  key={res}
                                  type="button"
                                  onClick={() => {
                                    setApprovalResolution(res);
                                    if (res !== 'Refund') setRefundAmount('');
                                  }}
                                  className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[11px] font-medium transition ${
                                    active
                                      ? 'border-emerald-700 bg-emerald-700 text-white shadow-2xs'
                                      : 'border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50'
                                  }`}
                                >
                                  <Icon className="h-3.5 w-3.5" />
                                  <span className="truncate">{res}</span>
                                </button>
                              );
                            })}
                          </div>
                          {/* Keep accessible select synced for assistive clarity */}
                          <select
                            id={`approval-resolution-${mode}`}
                            aria-label="Resolution"
                            value={approvalResolution}
                            onChange={(e) => {
                              const next = e.target.value as ReturnResolution;
                              setApprovalResolution(next);
                              if (next !== 'Refund') setRefundAmount('');
                            }}
                            className="sr-only"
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
                              htmlFor={`refund-amount-${mode}`}
                              className="mb-1 block text-xs font-medium text-emerald-900"
                            >
                              Refund Amount (USD){' '}
                              <span className="text-rose-600">*</span>
                            </label>
                            <div className="relative">
                              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-medium text-slate-400">
                                $
                              </span>
                              <input
                                id={`refund-amount-${mode}`}
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={refundAmount}
                                onChange={(e) => setRefundAmount(e.target.value)}
                                placeholder="49.99"
                                className="w-full rounded-xl border border-emerald-300 bg-white py-2 pr-3 pl-7 text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                              />
                            </div>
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
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-medium text-white shadow-2xs transition hover:bg-emerald-800 disabled:opacity-60"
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
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-800 transition hover:bg-rose-100 disabled:opacity-60"
                      >
                        Reject Request
                      </button>
                    )}

                    {request.allowedTransitions.includes('Completed') && (
                      <button
                        type="button"
                        disabled={transitionBusy}
                        onClick={() => void handleTransition('Completed')}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-2xs transition hover:bg-slate-800 disabled:opacity-60"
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

              <div className="mt-5 border-t border-slate-200 pt-4">
                {request.canRemove ? (
                  !confirmRemove ? (
                    <button
                      type="button"
                      onClick={() => setConfirmRemove(true)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Take Request Off Desk
                    </button>
                  ) : (
                    <div className="space-y-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                      <p className="font-medium">
                        Take {request.reference} off the active desk?
                      </p>
                      <p className="text-rose-700">
                        This ticket will be archived from the active desk while keeping its full history intact.
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={removeBusy}
                          onClick={() => void handleRemove()}
                          className="flex-1 rounded-lg bg-rose-700 px-3 py-1.5 font-medium text-white hover:bg-rose-800 disabled:opacity-50"
                        >
                          {removeBusy ? 'Removing…' : 'Confirm Remove'}
                        </button>
                        <button
                          type="button"
                          disabled={removeBusy}
                          onClick={() => setConfirmRemove(false)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700"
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

            {/* Audit / Status Timeline */}
            <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <History className="h-4 w-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Status &amp; Audit Timeline
                </h2>
              </div>

              <ol className="relative mt-4 space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-slate-200">
                {request.events.map((ev) => (
                  <li key={ev.id} className="relative pl-5 text-xs">
                    <span
                      className="absolute top-1.5 left-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-500 ring-1 ring-slate-300"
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
      </div>
    </div>
  );
}
