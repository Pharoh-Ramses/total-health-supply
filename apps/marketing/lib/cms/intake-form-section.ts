import { stegaClean } from "next-sanity";
import { isIntakeKind, type IntakeKind } from "@ths/backend/intake";

import type { MarketingPage, MarketingSection } from "@/lib/cms/types";

export type IntakeFormLayout = "split" | "stacked";

type IntakeFormSection = Extract<MarketingSection, { _type: "intakeForm" }>;

export type IntakeFormSectionSource = Omit<
  Partial<IntakeFormSection>,
  "formKind" | "layout" | "highlights" | "campaign" | "practiceContext" | "productContext"
> & {
  formKind?: string | null;
  layout?: string | null;
  highlights?: readonly (string | null | undefined)[] | null;
  campaign?: string | null;
  practiceContext?: string | null;
  productContext?: string | null;
};

export type IntakeFormPageContext = {
  _type: MarketingPage["_type"];
  title?: string | null;
  directoryLabel?: string | null;
};

export type ResolvedIntakeFormSection =
  | {
      ok: true;
      formKind: IntakeKind;
      layout: IntakeFormLayout;
      sourcePath: "/" | `/${string}`;
      campaign?: string;
      practiceContext?: string;
      productContext?: string;
      highlights: string[];
    }
  | {
      ok: false;
      reason: string;
    };

function cleanOptionalText(value: string | null | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = stegaClean(value).trim();
  return trimmed || undefined;
}

function resolveLayout(
  rawLayout: string | null | undefined,
  formKind: IntakeKind,
): IntakeFormLayout {
  const cleaned = cleanOptionalText(rawLayout);
  if (cleaned === "split" || cleaned === "stacked") return cleaned;
  return formKind === "credit_application" ? "stacked" : "split";
}

export function resolveIntakeFormSection(
  section: IntakeFormSectionSource,
  page: IntakeFormPageContext,
  path: "/" | `/${string}`,
): ResolvedIntakeFormSection {
  const formKind = cleanOptionalText(section.formKind);
  if (!isIntakeKind(formKind)) {
    return { ok: false, reason: "Select a form type in Sanity Studio." };
  }

  const layout = resolveLayout(section.layout, formKind);
  const campaign = cleanOptionalText(section.campaign);
  const highlights = (section.highlights ?? [])
    .map((item) => cleanOptionalText(item))
    .filter((item): item is string => item !== undefined);

  const pagePractice =
    page._type === "practicePage"
      ? cleanOptionalText(page.directoryLabel) ?? cleanOptionalText(page.title)
      : undefined;
  const practiceContext =
    formKind === "quote"
      ? cleanOptionalText(section.practiceContext) ?? pagePractice
      : undefined;
  const productContext =
    formKind === "quote" ? cleanOptionalText(section.productContext) : undefined;

  return {
    ok: true,
    formKind,
    layout,
    sourcePath: path,
    ...(campaign ? { campaign } : {}),
    ...(practiceContext ? { practiceContext } : {}),
    ...(productContext ? { productContext } : {}),
    highlights,
  };
}

export function paintIntakeFormSection(valid: boolean, draft: boolean): boolean {
  return valid || draft;
}
