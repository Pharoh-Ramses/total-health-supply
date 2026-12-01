import {
  INTAKE_FORM_META,
  INTAKE_KINDS,
  isIntakeKind,
  type IntakeAddress,
  type IntakeKind,
  type NoticeState,
} from "@ths/backend/intake";

export type FormTab = "all" | IntakeKind;

export type BadgeTone = "positive" | "neutral" | "caution" | "info" | "critical";

export function parseFormTab(raw: string | null | undefined): FormTab {
  return isIntakeKind(raw) ? raw : "all";
}

export function formTabHref(tab: FormTab): string {
  return tab === "all" ? "/intake" : `/intake?form=${tab}`;
}

export function buildFormTabs(
  active: FormTab,
  counts?: { total: number; byKind: Record<IntakeKind, number> },
): Array<{ href: string; label: string; active: boolean; count: number | null }> {
  return [
    {
      href: formTabHref("all"),
      label: "All",
      active: active === "all",
      count: counts ? counts.total : null,
    },
    ...INTAKE_KINDS.map((kind) => ({
      href: formTabHref(kind),
      label: INTAKE_FORM_META[kind].label,
      active: active === kind,
      count: counts ? counts.byKind[kind] : null,
    })),
  ];
}

export function kindBadgeTone(kind: IntakeKind): BadgeTone {
  switch (kind) {
    case "contact":
      return "neutral";
    case "quote":
      return "info";
    case "individual":
      return "positive";
    case "credit_application":
      return "caution";
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

export function noticeBadgeMeta(notice: NoticeState): {
  label: string;
  tone: BadgeTone;
} {
  switch (notice) {
    case "accepted":
      return { label: "Email accepted", tone: "positive" };
    case "pending":
      return { label: "Email pending", tone: "neutral" };
    case "sending":
      return { label: "Sending email", tone: "info" };
    case "unconfigured":
      return { label: "Email not configured", tone: "neutral" };
    case "rejected":
      return { label: "Email rejected", tone: "critical" };
    case "unknown":
      return { label: "Delivery unconfirmed", tone: "caution" };
    default: {
      const unreachable: never = notice;
      return unreachable;
    }
  }
}

export function formatIntakeAddress(address: IntakeAddress): string[] {
  const street = address.street.trim();
  const suite = address.suite?.trim();
  const streetLine = suite ? `${street}, ${suite}` : street;
  const statePostal = [address.state.trim(), address.postalCode.trim()]
    .filter(Boolean)
    .join(" ");
  const localityLine = [address.city.trim(), statePostal]
    .filter(Boolean)
    .join(", ");
  return [streetLine, localityLine].filter(Boolean);
}

export function submissionSourcePath(
  kind: IntakeKind,
  sourcePath: string | null | undefined,
): string {
  const trimmed = sourcePath?.trim();
  return trimmed ? trimmed : INTAKE_FORM_META[kind].route;
}

export function isEmbeddedSourcePath(
  kind: IntakeKind,
  sourcePath: string | null | undefined,
): boolean {
  return submissionSourcePath(kind, sourcePath) !== INTAKE_FORM_META[kind].route;
}
