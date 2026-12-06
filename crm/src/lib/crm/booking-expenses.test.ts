import { describe, expect, it } from "vitest";
import {
  expenseCategoryLabel,
  isAllowedReceipt,
  parseExpenseAmount,
  RECEIPT_MAX_BYTES,
  reimbursementState,
  summarizeExpenses,
} from "./booking-expenses";

describe("parseExpenseAmount", () => {
  it("accepts typed money", () => {
    expect(parseExpenseAmount("36.23")).toBe(36.23);
    expect(parseExpenseAmount("$1,036.5")).toBe(1036.5);
    expect(parseExpenseAmount(" 40 ")).toBe(40);
  });

  it("rejects zero, negatives, extra decimals and junk", () => {
    for (const raw of ["0", "-5", "3.333", "abc", "", "1e3"]) {
      expect(parseExpenseAmount(raw)).toBeNull();
    }
    expect(parseExpenseAmount(undefined)).toBeNull();
  });
});

describe("reimbursable expenses", () => {
  const gas = { amount: "36.23", reimbursable: false, reimbursedOn: null };
  const truckOwed = { amount: "44.00", reimbursable: true, reimbursedOn: null };
  const truckPaid = { amount: "44.00", reimbursable: true, reimbursedOn: "2026-12-06" };

  it("knows where each expense stands", () => {
    expect(reimbursementState(gas)).toBe("none");
    expect(reimbursementState(truckOwed)).toBe("due");
    expect(reimbursementState(truckPaid)).toBe("paid");
  });

  it("keeps reimbursable money out of your costs, owed or paid back", () => {
    expect(summarizeExpenses([gas, truckOwed])).toEqual({ ownCosts: 36.23, owedBack: 44, paidBack: 0 });
    expect(summarizeExpenses([gas, truckPaid])).toEqual({ ownCosts: 36.23, owedBack: 0, paidBack: 44 });
    expect(summarizeExpenses([])).toEqual({ ownCosts: 0, owedBack: 0, paidBack: 0 });
  });

  it("adds cents without float drift", () => {
    const dimes = Array.from({ length: 3 }, () => ({ amount: "0.10", reimbursable: false, reimbursedOn: null }));
    expect(summarizeExpenses(dimes).ownCosts).toBe(0.3);
  });
});

describe("receipts", () => {
  it("allows photos and PDFs up to the limit", () => {
    expect(isAllowedReceipt({ type: "image/jpeg", size: 300_000 })).toBe(true);
    expect(isAllowedReceipt({ type: "application/pdf", size: RECEIPT_MAX_BYTES })).toBe(true);
    expect(isAllowedReceipt({ type: "image/jpeg", size: RECEIPT_MAX_BYTES + 1 })).toBe(false);
    expect(isAllowedReceipt({ type: "text/html", size: 100 })).toBe(false);
    expect(isAllowedReceipt({ type: "image/png", size: 0 })).toBe(false);
  });

  it("labels unknown categories as Other", () => {
    expect(expenseCategoryLabel("gas").label).toBe("Gas");
    expect(expenseCategoryLabel("mystery").label).toBe("Other");
  });
});
