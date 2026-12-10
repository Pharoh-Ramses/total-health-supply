import type { api } from "@ths/backend/api";
import type { FunctionReturnType } from "convex/server";

import { calendarDay, eventDay } from "./rx-approval";
import { SKU_CLASS_LABELS } from "./sku-class";

export type EligibilityRecord = NonNullable<
  NonNullable<FunctionReturnType<typeof api.fulfillment.orderDetail>>["eligibility"]
>;

export const METHOD_LABELS: Record<EligibilityRecord["method"], string> = {
  card: "Card",
  invoice: "Invoice",
  terms: "Net 30",
};

/** How many lines had each SKU class: "2 OTC, 1 Provider only". */
export function classCounts(lines: EligibilityRecord["lines"]): string {
  return Object.entries(SKU_CLASS_LABELS)
    .flatMap(([distributionClass, label]) => {
      const count = lines.filter((line) => line.class === distributionClass).length;
      return count > 0 ? [`${count} ${label}`] : [];
    })
    .join(", ");
}

/** The license as checkout copied it: "TX 12345, Dr. Ada. Verified by Sam Lee on Dec 5. Expires Jun 30, 2027." */
export function licenseText(
  license: NonNullable<EligibilityRecord["license"]>,
  nameOf: (userId: string) => string,
  today: string,
): string {
  const holder = license.practitioner ? `, ${license.practitioner}` : "";
  return `${license.state} ${license.number}${holder}. Verified by ${nameOf(license.review.by)} on ${eventDay(license.review.at, today)}. Expires ${calendarDay(license.review.expiresOn, today)}.`;
}
