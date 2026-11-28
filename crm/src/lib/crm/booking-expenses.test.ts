import { describe, expect, it } from "vitest";
import {
  expenseCategoryLabel,
  isAllowedReceipt,
  parseExpenseAmount,
  RECEIPT_MAX_BYTES,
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
