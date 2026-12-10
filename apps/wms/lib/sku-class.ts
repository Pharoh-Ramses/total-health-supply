import type { Doc } from "@ths/backend/dataModel";

/** Each SKU class as staff read it, from least to most strict before unclassified. */
export const SKU_CLASS_LABELS: Record<Doc<"skus">["distributionClass"], string> = {
  otc: "OTC",
  provider_only: "Provider only",
  restricted: "Restricted: controlled, compounded, or peptide",
  unclassified: "Unclassified",
};
