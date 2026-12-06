export const EXPENSE_CATEGORIES = [
  { value: "gas", label: "Gas", emoji: "⛽" },
  { value: "tolls", label: "Tolls", emoji: "🛣️" },
  { value: "parking", label: "Parking", emoji: "🅿️" },
  { value: "meals", label: "Meals", emoji: "🍽️" },
  { value: "lodging", label: "Lodging", emoji: "🏨" },
  { value: "supplies", label: "Supplies", emoji: "📦" },
  { value: "equipment", label: "Equipment", emoji: "🧰" },
  { value: "other", label: "Other", emoji: "🧾" },
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]["value"];

export const RECEIPT_MAX_BYTES = 4 * 1024 * 1024;

export const RECEIPT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "application/pdf",
] as const;

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return EXPENSE_CATEGORIES.some((category) => category.value === value);
}

export function expenseCategoryLabel(value: string) {
  return EXPENSE_CATEGORIES.find((category) => category.value === value) ?? EXPENSE_CATEGORIES.at(-1)!;
}

/** "$36.23" → 36.23; rejects negatives, junk and more than 2 decimals. */
export function parseExpenseAmount(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(cleaned)) return null;
  const amount = Number(cleaned);
  return amount > 0 ? amount : null;
}

/** none: your own cost. due: someone owes it back. paid: they paid it back. */
export const REIMBURSEMENT_STATES = ["none", "due", "paid"] as const;

export type ReimbursementState = (typeof REIMBURSEMENT_STATES)[number];

export function isReimbursementState(value: unknown): value is ReimbursementState {
  return (REIMBURSEMENT_STATES as readonly unknown[]).includes(value);
}

export function reimbursementState(expense: {
  reimbursable: boolean;
  reimbursedOn: string | null;
}): ReimbursementState {
  if (!expense.reimbursable) return "none";
  return expense.reimbursedOn ? "paid" : "due";
}

/**
 * Split a booking's expenses into what's yours and what's passed through.
 * Reimbursable expenses never count against the race's earnings: money that
 * comes back for them isn't income, so the paid amount stays untouched.
 */
export function summarizeExpenses(
  expenses: readonly { amount: string | number; reimbursable: boolean; reimbursedOn: string | null }[],
) {
  let ownCents = 0;
  let owedBackCents = 0;
  let paidBackCents = 0;
  for (const expense of expenses) {
    const cents = Math.round(Number(expense.amount) * 100);
    const state = reimbursementState(expense);
    if (state === "none") ownCents += cents;
    else if (state === "due") owedBackCents += cents;
    else paidBackCents += cents;
  }
  return {
    ownCosts: ownCents / 100,
    owedBack: owedBackCents / 100,
    paidBack: paidBackCents / 100,
  };
}

export function isAllowedReceipt(file: { type: string; size: number }) {
  return (
    file.size > 0 &&
    file.size <= RECEIPT_MAX_BYTES &&
    (RECEIPT_MIME_TYPES as readonly string[]).includes(file.type)
  );
}
