"use client";

import { Camera, Check, FileText, Paperclip, Plus, Trash2, Undo2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import {
  addBookingExpenseAction,
  attachExpenseReceiptAction,
  deleteBookingExpenseAction,
  setExpenseReimbursementAction,
} from "@/app/expense-actions";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import {
  EXPENSE_CATEGORIES,
  RECEIPT_MAX_BYTES,
  expenseCategoryLabel,
  reimbursementState,
  summarizeExpenses,
  type ExpenseCategory,
  type ReimbursementState,
} from "@/lib/crm/booking-expenses";

export type BookingExpense = {
  id: string;
  category: string;
  description: string | null;
  amount: string;
  spentOn: string | null;
  hasReceipt: boolean;
  receiptMime: string | null;
  /** Someone else pays this back, so it doesn't count against the race. */
  reimbursable: boolean;
  /** Day it was paid back (YYYY-MM-DD); null while still owed. */
  reimbursedOn: string | null;
};

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
}

function shortDay(isoDay: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
    .format(new Date(`${isoDay}T12:00:00Z`));
}

/**
 * Shrink a phone photo to ~1600px JPEG before upload so it stays well under
 * the upload limit. PDFs and anything the browser can't decode go as-is.
 */
async function prepareReceipt(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") || "receipt";
    return new File([blob], `${name}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

async function withPreparedReceipt(formData: FormData) {
  const file = formData.get("receipt");
  if (file instanceof File && file.size > 0) {
    const prepared = await prepareReceipt(file);
    if (prepared.size > RECEIPT_MAX_BYTES) {
      throw new Error("That receipt is still over 4 MB. Try a smaller photo or PDF.");
    }
    formData.set("receipt", prepared);
  } else {
    formData.delete("receipt");
  }
  return formData;
}

/** One-tap button that moves an expense between yours / owed back / paid back. */
function ReimbursementButton({
  bookingId,
  expenseId,
  state,
  onError,
  className,
  children,
}: {
  bookingId: string;
  expenseId: string;
  state: ReimbursementState;
  onError: (message: string | null) => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <form
      action={async (formData) => {
        onError(null);
        const result = await setExpenseReimbursementAction(formData);
        if (!result.ok) onError(result.message);
      }}
    >
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="expenseId" value={expenseId} />
      <input type="hidden" name="state" value={state} />
      <PendingSubmitButton className={className} pendingLabel="Saving…">
        {children}
      </PendingSubmitButton>
    </form>
  );
}

function ExpenseRow({ bookingId, expense }: { bookingId: string; expense: BookingExpense }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const attachForm = useRef<HTMLFormElement>(null);
  const category = expenseCategoryLabel(expense.category);
  const receiptUrl = `/api/bookings/${bookingId}/expenses/${expense.id}/receipt`;
  const payback = reimbursementState(expense);

  return (
    <li className="py-2">
      <div className="flex items-start gap-2.5">
        {expense.hasReceipt && expense.receiptMime?.startsWith("image/") ? (
          <a href={receiptUrl} target="_blank" rel="noreferrer" className="shrink-0" title="Open receipt">
            {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-gated receipt */}
            <img src={receiptUrl} alt="Receipt" className="size-10 rounded-md border border-slate-200 object-cover" />
          </a>
        ) : (
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-md bg-slate-100 text-lg">
            {category.emoji}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline justify-between gap-2">
            <span className="truncate font-medium text-slate-900">
              {category.label}
              {expense.description ? <span className="font-normal text-slate-500"> · {expense.description}</span> : null}
            </span>
            <span
              className={`shrink-0 font-semibold tabular-nums ${payback === "none" ? "text-slate-950" : "text-slate-400"}`}
              title={payback === "none" ? undefined : "Reimbursable: not counted against this race"}
            >
              {money(Number(expense.amount))}
            </span>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
            {expense.spentOn ? <span>{shortDay(expense.spentOn)}</span> : null}
            {payback === "paid" ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <Check aria-hidden className="size-3" />
                Paid back{expense.reimbursedOn ? ` ${shortDay(expense.reimbursedOn)}` : ""}
              </span>
            ) : payback === "due" ? (
              <span className="font-semibold text-amber-700">Waiting to be paid back</span>
            ) : null}
            {expense.hasReceipt ? (
              <a href={receiptUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
                {expense.receiptMime === "application/pdf" ? <FileText className="size-3" /> : <Paperclip className="size-3" />}
                Receipt
              </a>
            ) : (
              <form
                ref={attachForm}
                action={async (formData) => {
                  setError(null);
                  try {
                    const result = await attachExpenseReceiptAction(await withPreparedReceipt(formData));
                    if (!result.ok) setError(result.message);
                  } catch (cause) {
                    setError(cause instanceof Error ? cause.message : "Could not attach that receipt.");
                  }
                }}
              >
                <input type="hidden" name="bookingId" value={bookingId} />
                <input type="hidden" name="expenseId" value={expense.id} />
                <input
                  ref={fileInput}
                  type="file"
                  name="receipt"
                  accept="image/*,application/pdf"
                  className="sr-only"
                  onChange={() => attachForm.current?.requestSubmit()}
                />
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-brand-700"
                >
                  <Camera className="size-3" /> Add receipt
                </button>
              </form>
            )}
            {payback === "none" ? (
              <ReimbursementButton
                bookingId={bookingId}
                expenseId={expense.id}
                state="due"
                onError={setError}
                className="font-semibold text-slate-500 hover:text-brand-700"
              >
                Getting paid back?
              </ReimbursementButton>
            ) : payback === "due" ? (
              <>
                <ReimbursementButton
                  bookingId={bookingId}
                  expenseId={expense.id}
                  state="paid"
                  onError={setError}
                  className="font-semibold text-brand-700 hover:underline"
                >
                  Mark paid back
                </ReimbursementButton>
                <ReimbursementButton
                  bookingId={bookingId}
                  expenseId={expense.id}
                  state="none"
                  onError={setError}
                  className="font-semibold text-slate-500 hover:text-brand-700"
                >
                  Not reimbursable
                </ReimbursementButton>
              </>
            ) : (
              <ReimbursementButton
                bookingId={bookingId}
                expenseId={expense.id}
                state="due"
                onError={setError}
                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-brand-700"
              >
                <Undo2 aria-hidden className="size-3" /> Undo
              </ReimbursementButton>
            )}
            {confirming ? (
              <form
                action={async (formData) => {
                  const result = await deleteBookingExpenseAction(formData);
                  if (!result.ok) setError(result.message);
                }}
                className="inline-flex items-center gap-2"
              >
                <input type="hidden" name="bookingId" value={bookingId} />
                <input type="hidden" name="expenseId" value={expense.id} />
                <PendingSubmitButton className="font-semibold text-red-700" pendingLabel="Removing…">Remove it</PendingSubmitButton>
                <button type="button" onClick={() => setConfirming(false)} className="font-semibold text-slate-500">Keep</button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                aria-label="Remove expense"
                className="inline-flex items-center text-slate-400 hover:text-red-700"
              >
                <Trash2 className="size-3" />
              </button>
            )}
          </p>
          {error ? <p className="mt-1 text-xs text-red-700" role="alert">{error}</p> : null}
        </div>
      </div>
    </li>
  );
}

export function BookingExpenses({
  bookingId,
  expenses,
  today,
  revenue,
}: {
  bookingId: string;
  expenses: BookingExpense[];
  today: string;
  /** Paid (or expected) amount, to show what's left after expenses. */
  revenue?: number | null;
}) {
  const [adding, setAdding] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>("gas");
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const { ownCosts, owedBack, paidBack } = summarizeExpenses(expenses);
  const hasReimbursable = expenses.some((expense) => expense.reimbursable);

  return (
    <div className="border-t border-slate-100 pt-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-950">Expenses</h3>
        {expenses.length ? (
          <span className="text-sm font-semibold tabular-nums text-slate-700">
            {hasReimbursable ? <span className="font-normal text-slate-500">Your costs </span> : null}
            {money(ownCosts)}
          </span>
        ) : null}
      </div>
      {expenses.length ? (
        <ul className="mt-1 divide-y divide-slate-100 text-sm">
          {expenses.map((expense) => (
            <ExpenseRow key={expense.id} bookingId={bookingId} expense={expense} />
          ))}
        </ul>
      ) : !adding ? (
        <p className="mt-1 text-xs text-slate-500">Gas, tolls, parking… anything you spent on this race.</p>
      ) : null}
      {expenses.length > 0 && revenue != null && revenue > 0 ? (
        <p className="mt-1 flex justify-between border-t border-dashed border-slate-200 pt-2 text-sm">
          <span className="text-slate-500">Net after costs</span>
          <span className="font-bold tabular-nums text-slate-950">{money(revenue - ownCosts)}</span>
        </p>
      ) : null}
      {owedBack > 0 ? (
        <p className="mt-1 flex justify-between text-sm">
          <span className="text-amber-700">Waiting to be paid back</span>
          <span className="font-semibold tabular-nums text-amber-700">{money(owedBack)}</span>
        </p>
      ) : null}
      {paidBack > 0 ? (
        <p className="mt-1 flex justify-between text-sm">
          <span className="text-slate-500">Paid back</span>
          <span className="font-semibold tabular-nums text-slate-500">{money(paidBack)}</span>
        </p>
      ) : null}
      {hasReimbursable ? (
        <p className="mt-1 text-xs text-slate-400">Reimbursable expenses and their paybacks stay out of this race&apos;s earnings.</p>
      ) : null}

      {adding ? (
        <form
          ref={formRef}
          className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3"
          action={async (formData) => {
            setError(null);
            try {
              const result = await addBookingExpenseAction(await withPreparedReceipt(formData));
              if (result.ok) {
                formRef.current?.reset();
                setFileName(null);
                setAdding(false);
              } else {
                setError(result.message);
              }
            } catch (cause) {
              setError(cause instanceof Error ? cause.message : "Could not save that expense.");
            }
          }}
        >
          <input type="hidden" name="bookingId" value={bookingId} />
          <input type="hidden" name="category" value={category} />
          <div className="flex flex-wrap gap-1" role="group" aria-label="Kind of expense">
            {EXPENSE_CATEGORIES.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={category === option.value}
                onClick={() => setCategory(option.value)}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  category === option.value
                    ? "bg-brand-700 text-white"
                    : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-brand-600"
                }`}
              >
                <span aria-hidden>{option.emoji}</span> {option.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-semibold text-slate-600">
              Amount
              <span className="relative mt-1 block">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">$</span>
                <input
                  name="amount"
                  required
                  inputMode="decimal"
                  autoFocus
                  placeholder="36.23"
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-6 pr-2 text-sm tabular-nums"
                />
              </span>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Date
              <input
                type="date"
                name="spentOn"
                defaultValue={today}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
              />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-600">
            Note <span className="font-normal text-slate-400">(optional)</span>
            <input
              name="description"
              maxLength={500}
              placeholder="Shell on I-4, round trip…"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            />
          </label>
          <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="reimbursable" className="mt-0.5 size-4 rounded border-slate-300 text-brand-700" />
            <span>
              I&apos;m getting paid back for this
              <span className="block text-xs text-slate-500">Won&apos;t count against this race&apos;s earnings.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 hover:border-brand-600">
            <Camera aria-hidden className="size-4 text-slate-400" />
            <span className="min-w-0 flex-1 truncate">{fileName ?? "Add a receipt photo or PDF"}</span>
            <input
              type="file"
              name="receipt"
              accept="image/*,application/pdf"
              className="sr-only"
              onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)}
            />
          </label>
          {error ? <p className="text-xs text-red-700" role="alert">{error}</p> : null}
          <div className="flex items-center gap-2">
            <PendingSubmitButton className="rounded-lg bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800" pendingLabel="Saving…">
              Save expense
            </PendingSubmitButton>
            <button type="button" onClick={() => { setAdding(false); setError(null); }} className="px-2 py-1.5 text-sm font-semibold text-slate-500">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50"
        >
          <Plus aria-hidden className="size-3.5" /> Add expense
        </button>
      )}
    </div>
  );
}
