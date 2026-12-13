import { describe, expect, it } from "vitest";
import { formatInquiryDetail, parseInquiryFilter } from "./inquiries";

describe("parseInquiryFilter", () => {
  it("defaults to open", () => {
    expect(parseInquiryFilter(undefined)).toBe("open");
    expect(parseInquiryFilter("nonsense")).toBe("open");
  });

  it("accepts statuses and all", () => {
    expect(parseInquiryFilter("all")).toBe("all");
    expect(parseInquiryFilter("replied")).toBe("replied");
    expect(parseInquiryFilter("spam")).toBe("spam");
  });
});

describe("formatInquiryDetail", () => {
  it("joins lists and drops empty values", () => {
    expect(formatInquiryDetail(["5K", "10K"])).toBe("5K, 10K");
    expect(formatInquiryDetail(null)).toBe("");
    expect(formatInquiryDetail(350)).toBe("350");
  });
});
