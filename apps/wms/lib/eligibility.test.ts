import type { Id } from "@ths/backend/dataModel";
import { describe, expect, it } from "vitest";

import {
  classCounts,
  licenseText,
  METHOD_LABELS,
  type EligibilityRecord,
} from "./eligibility";

const TODAY = "2026-12-09";
/** Noon UTC, so the local day is Dec 5 from UTC-11 to UTC+11. */
const DEC_5 = Date.UTC(2026, 11, 5, 12);
const line = (
  sku: string,
  distributionClass: EligibilityRecord["lines"][number]["class"],
) => ({
  skuId: sku as Id<"skus">,
  sku,
  class: distributionClass,
});

describe("classCounts", () => {
  it("counts lines by SKU class, least strict first", () => {
    expect(
      classCounts([
        line("LIDO", "provider_only"),
        line("GLV", "otc"),
        line("GAUZE", "otc"),
      ]),
    ).toBe("2 OTC, 1 Provider only");
  });

  it("names a class no storefront sells when checkout read one", () => {
    expect(classCounts([{ sku: "GONE", class: "unclassified" }])).toBe(
      "1 Unclassified",
    );
  });
});

describe("licenseText", () => {
  const license = {
    state: "TX",
    number: "12345",
    practitioner: "Dr. Ada",
    review: {
      status: "verified" as const,
      at: DEC_5,
      by: "user_sam",
      expiresOn: "2027-06-30",
    },
  };
  const nameOf = (userId: string) =>
    userId === "user_sam" ? "Sam Lee" : "Former staff";

  it("names the license, who verified it and when, and its expiry as copied at checkout", () => {
    expect(licenseText(license, nameOf, TODAY)).toBe(
      "TX 12345, Dr. Ada. Verified by Sam Lee on Dec 5. Expires Jun 30, 2027.",
    );
  });

  it("leaves out a practitioner the license does not name", () => {
    expect(
      licenseText({ ...license, practitioner: undefined }, nameOf, TODAY),
    ).toBe("TX 12345. Verified by Sam Lee on Dec 5. Expires Jun 30, 2027.");
  });
});

describe("METHOD_LABELS", () => {
  it("labels card, invoice, and Net 30 methods", () => {
    expect(METHOD_LABELS).toEqual({
      card: "Card",
      invoice: "Invoice",
      terms: "Net 30",
    });
  });
});
