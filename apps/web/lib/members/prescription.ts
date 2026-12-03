import type { api } from "@ths/backend/api";
import {
  businessDay,
  LICENSE_DOCUMENT_MAX_BYTES,
  LICENSE_DOCUMENT_TYPES,
  type LicenseDocument,
  type RxStanding,
  type ShopperLicense,
} from "@ths/backend/licenses";
import type { FunctionArgs } from "convex/server";

import { US_STATES } from "@/lib/checkout/address";
import type { Refusal } from "@/lib/members/onboarding";

export type RxRequestInput = FunctionArgs<typeof api.members.requestRxApproval>;
export type SignupRx = NonNullable<FunctionArgs<typeof api.members.join>["rx"]>;

export const LICENSE_FILE_ACCEPT = [...LICENSE_DOCUMENT_TYPES, ".pdf", ".jpg", ".jpeg", ".png", ".webp"].join(",");

/** Why a picked file cannot be uploaded, or null when it can. Mirrors the bucket's own check. */
export function licenseFileProblem(file: { type: string; size: number }): string | null {
  if (!(LICENSE_DOCUMENT_TYPES as ReadonlyArray<string>).includes(file.type)) return "Choose a PDF, JPG, PNG, or WebP file.";
  if (file.size <= 0) return "That file is empty. Choose another.";
  if (file.size > LICENSE_DOCUMENT_MAX_BYTES) return "That file is over 10 MB. Choose a smaller file.";
  return null;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Field names the Rx forms share, so a backend refusal lands on the input it is about. */
export const RX_FIELDS = {
  state: "licenseState",
  number: "licenseNumber",
  practitioner: "rx.practitioner",
  document: "rx.document",
} as const;

const DOCUMENT_INPUTS = {
  key: `${RX_FIELDS.document}.key`,
  name: `${RX_FIELDS.document}.name`,
  contentType: `${RX_FIELDS.document}.contentType`,
  size: `${RX_FIELDS.document}.size`,
} as const;

/** The hidden inputs an uploaded document writes into its form. */
export function documentInputs(document: LicenseDocument): Array<{ name: string; value: string }> {
  return [
    { name: DOCUMENT_INPUTS.key, value: document.key },
    { name: DOCUMENT_INPUTS.name, value: document.name },
    { name: DOCUMENT_INPUTS.contentType, value: document.contentType },
    { name: DOCUMENT_INPUTS.size, value: String(document.size) },
  ];
}

/** The uploaded document a form carries, or undefined when none was uploaded. */
export function readLicenseDocument(data: FormData): LicenseDocument | undefined {
  const text = (name: string) => String(data.get(name) ?? "");
  const key = text(DOCUMENT_INPUTS.key);
  const size = Number(text(DOCUMENT_INPUTS.size));
  if (key === "" || !Number.isInteger(size) || size <= 0) return undefined;
  return { key, name: text(DOCUMENT_INPUTS.name), contentType: text(DOCUMENT_INPUTS.contentType), size };
}

export const SIGNUP_RX_CHOICE = "rx";

/** The signup form's prescription answer. Undefined when the practice did not ask, so an edit leaves licenses alone. */
export function readSignupRx(data: FormData): SignupRx | undefined {
  if (data.get(SIGNUP_RX_CHOICE) !== "yes") return undefined;
  const document = readLicenseDocument(data);
  return { practitioner: String(data.get(RX_FIELDS.practitioner) ?? ""), ...(document ? { document } : {}) };
}

/** The hub's request form. The backend checks every field. */
export function readRxRequest(data: FormData): RxRequestInput {
  const document = readLicenseDocument(data);
  return {
    state: String(data.get(RX_FIELDS.state) ?? ""),
    number: String(data.get(RX_FIELDS.number) ?? ""),
    practitioner: String(data.get(RX_FIELDS.practitioner) ?? ""),
    ...(document ? { document } : {}),
  };
}

const REFUSAL_FIELDS: Partial<Record<string, string>> = {
  invalid_state: RX_FIELDS.state,
  invalid_number: RX_FIELDS.number,
  invalid_practitioner: RX_FIELDS.practitioner,
  invalid_document: RX_FIELDS.document,
};

/** A license refusal pointed at the field it is about. Other refusals pass through. */
export function withRxField(refusal: Refusal): Refusal {
  const field = refusal.field ?? REFUSAL_FIELDS[refusal.code];
  return field ? { ...refusal, field } : refusal;
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** A YYYY-MM-DD calendar day, such as a license expiry, as "Dec 31, 2027". */
export function formatDay(day: string): string {
  return DAY_FORMAT.format(new Date(`${day}T00:00:00Z`));
}

/** Today on the business calendar. A page reads it once and hands it down, so server and browser agree. */
export function businessToday(): string {
  return businessDay(Date.now());
}

/** A moment, as the day it fell on in the business calendar. */
export function formatAt(at: number): string {
  return formatDay(businessDay(at));
}

export function stateName(code: string): string {
  return US_STATES.find((state) => state.code === code)?.name ?? code;
}

/** A license review as the shopper sees it on a given day: a verified license past its expiry reads as expired. */
export type RxReview = ShopperLicense["review"] | { status: "expired"; at: number; expiresOn: string };

export function rxReview(license: ShopperLicense, today: string): RxReview {
  const { review } = license;
  return review.status === "verified" && review.expiresOn < today ? { ...review, status: "expired" } : review;
}

export type ClosedRxReview = Extract<RxReview, { status: "declined" | "revoked" | "expired" }>;

/** One state's prescription access in a sentence, such as "Approved for TX until Dec 31, 2027." */
export function rxHeadline(state: string, review: RxReview): string {
  switch (review.status) {
    case "requested":
      return `Requested for ${state} on ${formatAt(review.at)}. We're verifying it with the ${stateName(state)} board.`;
    case "verified":
      return `Approved for ${state} until ${formatDay(review.expiresOn)}.`;
    case "expired":
      return `Expired for ${state} on ${formatDay(review.expiresOn)}.`;
    case "declined":
      return `Declined for ${state} on ${formatAt(review.at)}.`;
    case "revoked":
      return `Revoked for ${state} on ${formatAt(review.at)}.`;
  }
}

export type StepTone = "done" | "current" | "warning" | "danger" | "idle";

/** The prescription step at a glance. Any current approval leads, then a request waiting on staff. */
export function rxSummary(
  licenses: ReadonlyArray<ShopperLicense>,
  standing: RxStanding,
  today: string,
): { tone: StepTone; label: string } {
  if (standing.approved.length > 0) return { tone: "done", label: "Approved" };
  if (standing.requested.length > 0) return { tone: "current", label: "In review" };
  if (standing.todo === "add_license") return { tone: "warning", label: "License needed" };
  const statuses = new Set(licenses.map((license) => rxReview(license, today).status));
  if (statuses.has("declined")) return { tone: "danger", label: "Declined" };
  if (statuses.has("revoked")) return { tone: "danger", label: "Revoked" };
  if (statuses.has("expired")) return { tone: "warning", label: "Expired" };
  return { tone: "idle", label: "Not requested" };
}

/**
 * What the practice form shows for prescription access on an edit. A request
 * or a current approval for the signup's license state is on file and shown
 * read-only. Otherwise the form asks, with the last answer when there was one.
 */
export type SignupRxPrompt =
  | { kind: "ask"; state: string; previous: ClosedRxReview | null }
  | { kind: "on_file"; license: ShopperLicense; review: Extract<RxReview, { status: "requested" | "verified" }> };

export function signupRxPrompt(licenses: ReadonlyArray<ShopperLicense>, state: string, today: string): SignupRxPrompt {
  const license = licenses.find((row) => row.state === state);
  if (!license) return { kind: "ask", state, previous: null };
  const review = rxReview(license, today);
  return review.status === "requested" || review.status === "verified"
    ? { kind: "on_file", license, review }
    : { kind: "ask", state, previous: review };
}
