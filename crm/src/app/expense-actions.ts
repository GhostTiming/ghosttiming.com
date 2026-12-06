"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getPool } from "@/db";
import { requireBookingOperator } from "@/lib/auth/server";
import { appendAuditActivity } from "@/lib/crm/audit";
import {
  expenseCategoryLabel,
  isAllowedReceipt,
  isExpenseCategory,
  isReimbursementState,
  parseExpenseAmount,
  RECEIPT_MAX_BYTES,
} from "@/lib/crm/booking-expenses";
import { actionFailureResult } from "@/lib/next-control-flow";

const uuid = z.string().uuid();

async function requireFinancialOperator(bookingId: string) {
  const operator = await requireBookingOperator(bookingId);
  if (!operator.access.canViewFinancials(operator.organizationId)) {
    throw new Error("You can't change this booking's money.");
  }
  return operator;
}

async function readReceipt(value: FormDataEntryValue | null) {
  if (!value || typeof value === "string" || value.size === 0) return null;
  if (!isAllowedReceipt(value)) {
    throw new Error(
      value.size > RECEIPT_MAX_BYTES
        ? "That receipt is too big. Use a photo or PDF under 4 MB."
        : "Receipts can be a photo (JPG, PNG, HEIC) or a PDF.",
    );
  }
  return {
    bytes: Buffer.from(await value.arrayBuffer()),
    mime: value.type,
    name: value.name.slice(0, 200) || "receipt",
    size: value.size,
  };
}

function refresh(bookingId: string) {
  revalidatePath(`/bookings/${bookingId}`);
  revalidatePath("/bookings");
}

const money = (amount: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);

export async function addBookingExpenseAction(formData: FormData) {
  try {
    const bookingId = uuid.parse(formData.get("bookingId"));
    const { user } = await requireFinancialOperator(bookingId);
    const amount = parseExpenseAmount(formData.get("amount"));
    if (amount == null) throw new Error("Enter an amount like 36.23.");
    const categoryRaw = formData.get("category");
    const category = isExpenseCategory(categoryRaw) ? categoryRaw : "other";
    const spentOn = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
      .parse(formData.get("spentOn") || undefined);
    const description = z.string().trim().max(500).parse(formData.get("description") || "") || null;
    const receipt = await readReceipt(formData.get("receipt"));
    const reimbursable = formData.get("reimbursable") === "on";

    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `
          INSERT INTO crm.booking_expenses
            (booking_id, category, description, amount, spent_on,
             receipt, receipt_mime, receipt_name, receipt_size, created_by_user_id, reimbursable)
          VALUES ($1::uuid, $2, $3, $4::numeric, $5::date, $6, $7, $8, $9, $10::uuid, $11)
        `,
        [
          bookingId, category, description, amount, spentOn ?? null,
          receipt?.bytes ?? null, receipt?.mime ?? null, receipt?.name ?? null,
          receipt?.size ?? null, user.id, reimbursable,
        ],
      );
      await appendAuditActivity(client, { bookingId }, user,
        `Expense added: ${expenseCategoryLabel(category).label} ${money(amount)}${reimbursable ? ", to be paid back" : ""}${receipt ? " (receipt attached)" : ""}`);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    refresh(bookingId);
    return { ok: true as const };
  } catch (error) {
    return actionFailureResult(error, "Could not save that expense.");
  }
}

/** Add or replace the receipt on an expense that's already saved. */
export async function attachExpenseReceiptAction(formData: FormData) {
  try {
    const bookingId = uuid.parse(formData.get("bookingId"));
    const expenseId = uuid.parse(formData.get("expenseId"));
    await requireFinancialOperator(bookingId);
    const receipt = await readReceipt(formData.get("receipt"));
    if (!receipt) throw new Error("Choose a photo or PDF of the receipt.");
    const changed = await getPool().query(
      `
        UPDATE crm.booking_expenses
        SET receipt = $3, receipt_mime = $4, receipt_name = $5, receipt_size = $6, updated_at = now()
        WHERE id = $1::uuid AND booking_id = $2::uuid
      `,
      [expenseId, bookingId, receipt.bytes, receipt.mime, receipt.name, receipt.size],
    );
    if (!changed.rowCount) throw new Error("Expense not found.");
    refresh(bookingId);
    return { ok: true as const };
  } catch (error) {
    return actionFailureResult(error, "Could not attach that receipt.");
  }
}

/**
 * Mark an expense as yours ("none"), owed back ("due") or paid back ("paid").
 * Being paid back is logged here only; the booking's paid amount is never touched,
 * so reimbursements can't inflate what the race earned.
 */
export async function setExpenseReimbursementAction(formData: FormData) {
  try {
    const bookingId = uuid.parse(formData.get("bookingId"));
    const expenseId = uuid.parse(formData.get("expenseId"));
    const state = formData.get("state");
    if (!isReimbursementState(state)) throw new Error("Pick how this expense is being handled.");
    const { user } = await requireFinancialOperator(bookingId);
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const changed = await client.query<{ category: string; amount: string }>(
        `
          UPDATE crm.booking_expenses
          SET reimbursable = ($3::text <> 'none'),
              reimbursed_on = CASE WHEN $3::text = 'paid'
                THEN COALESCE(reimbursed_on, (now() AT TIME ZONE 'America/New_York')::date)
                ELSE NULL END,
              updated_at = now()
          WHERE id = $1::uuid AND booking_id = $2::uuid
          RETURNING category, amount::text
        `,
        [expenseId, bookingId, state],
      );
      const row = changed.rows[0];
      if (!row) throw new Error("Expense not found.");
      const what = `${expenseCategoryLabel(row.category).label} ${money(Number(row.amount))}`;
      await appendAuditActivity(client, { bookingId }, user,
        state === "paid"
          ? `Expense paid back: ${what}`
          : state === "due"
            ? `Expense marked reimbursable: ${what}`
            : `Expense no longer reimbursable: ${what}`);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    refresh(bookingId);
    return { ok: true as const };
  } catch (error) {
    return actionFailureResult(error, "Could not update that expense.");
  }
}

export async function deleteBookingExpenseAction(formData: FormData) {
  try {
    const bookingId = uuid.parse(formData.get("bookingId"));
    const expenseId = uuid.parse(formData.get("expenseId"));
    const { user } = await requireFinancialOperator(bookingId);
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const removed = await client.query<{ category: string; amount: string }>(
        `DELETE FROM crm.booking_expenses WHERE id = $1::uuid AND booking_id = $2::uuid
         RETURNING category, amount::text`,
        [expenseId, bookingId],
      );
      const row = removed.rows[0];
      if (!row) throw new Error("Expense not found.");
      await appendAuditActivity(client, { bookingId }, user,
        `Expense removed: ${expenseCategoryLabel(row.category).label} ${money(Number(row.amount))}`);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    refresh(bookingId);
    return { ok: true as const };
  } catch (error) {
    return actionFailureResult(error, "Could not remove that expense.");
  }
}
