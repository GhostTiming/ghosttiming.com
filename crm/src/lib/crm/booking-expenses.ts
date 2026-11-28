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

export function isAllowedReceipt(file: { type: string; size: number }) {
  return (
    file.size > 0 &&
    file.size <= RECEIPT_MAX_BYTES &&
    (RECEIPT_MIME_TYPES as readonly string[]).includes(file.type)
  );
}
