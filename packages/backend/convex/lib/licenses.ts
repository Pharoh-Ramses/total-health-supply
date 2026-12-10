import { v, type Infer } from "convex/values";

import type { Membership } from "./clients";
import { refuse } from "./command";
import { stateName, US_STATES } from "./members";

export const LICENSE_DOCUMENT_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export type LicenseDocumentType = (typeof LICENSE_DOCUMENT_TYPES)[number];
export const LICENSE_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
const DOCUMENT_NAME_MAX = 200;
const NUMBER_MAX = 64;
const PRACTITIONER_MAX = 120;
const TEXT_MAX = 500;
const HISTORY_MAX = 20;
/** The time zone whose calendar day decides whether a license is current. */
const BUSINESS_TIME_ZONE = "America/Los_Angeles";

export const licenseDocumentV = v.object({
  /** Tigris object key, "license-documents/<owner>/<uuid>". */
  key: v.string(),
  /** File name as uploaded, for display. */
  name: v.string(),
  contentType: v.string(),
  /** Bytes, at most 10 MB. */
  size: v.number(),
});
export type LicenseDocument = Infer<typeof licenseDocumentV>;

export const verifiedReviewV = v.object({
  status: v.literal("verified"),
  at: v.number(),
  /** Staff user id. */
  by: v.string(),
  /** YYYY-MM-DD, the last day the license is valid. */
  expiresOn: v.string(),
  /** Where staff checked it. */
  note: v.optional(v.string()),
});

export const licenseReviewV = v.union(
  /** `by` is the requesting shopper's email. */
  v.object({ status: v.literal("requested"), at: v.number(), by: v.string() }),
  verifiedReviewV,
  v.object({
    status: v.literal("declined"),
    at: v.number(),
    by: v.string(),
    reason: v.string(),
    /** Present when a membership decision closed the request, not a staff review of the license. */
    cause: v.optional(v.literal("membership")),
  }),
  v.object({ status: v.literal("revoked"), at: v.number(), by: v.string(), reason: v.string() }),
);
export type LicenseReview = Infer<typeof licenseReviewV>;

/** How long staff take to review a license or an application, for every message that promises it. */
export const REVIEW_TURNAROUND = "usually within one business day";

/** A license as it stood when it was superseded. Records written before this shape have no number. */
export const licenseRecordV = v.object({
  number: v.optional(v.string()),
  practitioner: v.optional(v.string()),
  document: v.optional(licenseDocumentV),
  review: licenseReviewV,
});
export type LicenseRecord = Infer<typeof licenseRecordV>;

/** A renewed license the shopper sent for a current approval. The approval stays in force while staff check it. */
export const licenseRenewalV = v.object({
  number: v.string(),
  practitioner: v.string(),
  document: v.optional(licenseDocumentV),
  at: v.number(),
  /** The shopper's email. */
  by: v.string(),
  /** Staff could not verify it, or a membership decision closed it. The approval still runs to its expiry, and the shopper can send another. */
  declined: v.optional(
    v.object({
      at: v.number(),
      by: v.string(),
      reason: v.string(),
      /** Present when a membership decision closed the renewal, not a staff review of the license. */
      cause: v.optional(v.literal("membership")),
    }),
  ),
});
export type LicenseRenewal = Infer<typeof licenseRenewalV>;

/** A client holds at most one license per issuing state. Rx approval is derived from it, never stored. */
export const licenseV = v.object({
  /** Two-letter code of the issuing state. */
  state: v.string(),
  number: v.string(),
  /** Absent only on licenses staff entered without one. */
  practitioner: v.optional(v.string()),
  document: v.optional(licenseDocumentV),
  review: licenseReviewV,
  /** Only beside a verified review. Any new review replaces it. */
  renewal: v.optional(licenseRenewalV),
  /** Earlier records of this state's license, oldest first. */
  history: v.optional(v.array(licenseRecordV)),
});
export type License = Infer<typeof licenseV>;

/**
 * Which version of a state's license someone saw. Every change to the review
 * or the renewal moves it, so a staff decision names the revision it answers.
 */
export function revisionOf(license: License): number {
  return license.renewal?.declined?.at ?? license.renewal?.at ?? license.review.at;
}

/** The document with `key` on the license, its renewal, or one of its records, or null when none holds it any more. */
export function documentWithKey(license: License, key: string): LicenseDocument | null {
  const documents = [license.document, license.renewal?.document, ...(license.history ?? []).map((record) => record.document)];
  return documents.find((document) => document?.key === key) ?? null;
}

/** A renewal staff have not answered yet. */
export function pendingRenewal(license: License): LicenseRenewal | null {
  return license.renewal && !license.renewal.declined ? license.renewal : null;
}

/** Whether the license holds a request or a renewal that waits on staff. */
export function waitsOnStaff(license: License): boolean {
  return license.review.status === "requested" || pendingRenewal(license) !== null;
}

/**
 * The stored shape until `migrations.upgradeLicenses` has run: history
 * entries written before records hold the review alone. Narrow the schema to
 * `licenseV` once none is left.
 */
export const storedLicenseV = v.object({ ...licenseV.fields, history: v.optional(v.array(v.union(licenseRecordV, licenseReviewV))) });
type StoredLicense = Infer<typeof storedLicenseV>;

export function asRecord(entry: LicenseRecord | LicenseReview): LicenseRecord {
  return "review" in entry ? entry : { review: entry };
}

const LEGACY_MEMBERSHIP_REVOKED_RX_REASON =
  "Your membership was revoked. Contact customer care to ask for prescription access again.";

function isMembershipClosureReason(reason: string): boolean {
  return (
    reason === MEMBERSHIP_DECLINED_RX_REASON ||
    reason === MEMBERSHIP_REVOKED_RX_REASON ||
    reason === LEGACY_MEMBERSHIP_REVOKED_RX_REASON
  );
}

function normalizeReview(review: LicenseReview): LicenseReview {
  return review.status === "declined" && !review.cause && isMembershipClosureReason(review.reason)
    ? { ...review, cause: "membership" }
    : review;
}

function normalizeRenewal(renewal: LicenseRenewal | undefined): LicenseRenewal | undefined {
  if (!renewal?.declined || renewal.declined.cause || !isMembershipClosureReason(renewal.declined.reason)) {
    return renewal;
  }
  return { ...renewal, declined: { ...renewal.declined, cause: "membership" } };
}

/** A client's licenses, read through the one boundary that upgrades legacy history entries and membership closures. */
export function licensesOf(client: { licenses?: ReadonlyArray<StoredLicense> }): License[] {
  return (client.licenses ?? []).map(({ history, review, renewal, ...license }) => {
    const normalizedRenewal = normalizeRenewal(renewal);
    return {
      ...license,
      review: normalizeReview(review),
      ...(normalizedRenewal ? { renewal: normalizedRenewal } : {}),
      ...(history
        ? {
            history: history.map((entry) => {
              const record = asRecord(entry);
              return { ...record, review: normalizeReview(record.review) };
            }),
          }
        : {}),
    };
  });
}
export type VerifiedLicense = License & { review: Extract<LicenseReview, { status: "verified" }> };

/** Sale orders holding at least one provider-only line. Absent when there are none. */
export const rxHistoryV = v.object({ orderCount: v.number(), lastOrderAt: v.number() });
export type RxHistory = Infer<typeof rxHistoryV>;

export type RxDenied = { kind: "denied"; reason: "no_license" | "not_approved" | "expired" | "other_state" };
export type RxAccess = { kind: "approved"; license: VerifiedLicense } | RxDenied;

export const rxStandingV = v.object({
  /** Current verified licenses, soonest expiry first. Non-empty means the client is Rx approved. */
  approved: v.array(v.object({ state: v.string(), expiresOn: v.string() })),
  /** States with a request that waits on staff. */
  requested: v.array(v.string()),
  /** States whose verified license has a renewal that waits on staff. */
  renewing: v.array(v.string()),
  /** States whose current approval has a staff-declined renewal. */
  renewalDeclined: v.array(v.string()),
  /** Verified licenses past their expiry, most recently expired first. */
  expired: v.array(v.object({ state: v.string(), expiresOn: v.string() })),
  /** States whose request was declined or whose license staff revoked, most recent first. `cause` marks a membership decision. */
  closed: v.array(
    v.object({
      state: v.string(),
      status: v.union(v.literal("declined"), v.literal("revoked")),
      at: v.number(),
      cause: v.optional(v.literal("membership")),
    }),
  ),
  /** The staff to-do, if any. */
  todo: v.union(v.null(), v.literal("review_request"), v.literal("add_license")),
  history: v.union(v.null(), rxHistoryV),
});
export type RxStanding = Infer<typeof rxStandingV>;

/** Today's date, YYYY-MM-DD, on the business calendar. */
export function businessDay(now: number): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether `day` is a real calendar date written YYYY-MM-DD. */
export function isDay(day: string): boolean {
  const match = DAY.exec(day);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === day;
}

export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

export function isCurrent(license: License, today: string): license is VerifiedLicense {
  return license.review.status === "verified" && license.review.expiresOn >= today;
}

/** Whether the client may order Rx for delivery to `shipToState`. A null ship-to asks whether any license is current. */
export function rxAccess(licenses: ReadonlyArray<License>, shipToState: string | null, today: string): RxAccess {
  const denied = (reason: RxDenied["reason"]): RxDenied => ({ kind: "denied", reason });
  if (licenses.length === 0) return denied("no_license");
  const candidates = shipToState === null ? licenses : licenses.filter((license) => license.state === shipToState);
  if (candidates.length === 0) return denied("other_state");
  const current = candidates
    .filter((license) => isCurrent(license, today))
    .sort((a, b) => (b as VerifiedLicense).review.expiresOn.localeCompare((a as VerifiedLicense).review.expiresOn))[0];
  if (current) return { kind: "approved", license: current as VerifiedLicense };
  return denied(candidates.some((license) => license.review.status === "verified") ? "expired" : "not_approved");
}

/** The one derived view of a client's Rx approval that every surface reads. */
export function rxStanding(licenses: ReadonlyArray<License>, history: RxHistory | undefined, today: string): RxStanding {
  const approved = licenses
    .filter((license) => isCurrent(license, today))
    .map((license) => ({ state: license.state, expiresOn: (license as VerifiedLicense).review.expiresOn }))
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || a.state.localeCompare(b.state));
  const requested = licenses.filter((license) => license.review.status === "requested").map((license) => license.state);
  const renewing = licenses.filter((license) => pendingRenewal(license) !== null).map((license) => license.state);
  const renewalDeclined = licenses
    .filter(
      (license) =>
        isCurrent(license, today) &&
        license.renewal?.declined !== undefined &&
        !isHeldRenewal(license),
    )
    .map((license) => license.state);
  const expired = licenses
    .flatMap((license) =>
      license.review.status === "verified" && license.review.expiresOn < today ? [{ state: license.state, expiresOn: license.review.expiresOn }] : [],
    )
    .sort((a, b) => b.expiresOn.localeCompare(a.expiresOn) || a.state.localeCompare(b.state));
  const closed = licenses
    .flatMap(({ state, review }): RxStanding["closed"] =>
      review.status === "declined"
        ? [{ state, status: review.status, at: review.at, ...(review.cause ? { cause: review.cause } : {}) }]
        : review.status === "revoked"
          ? [{ state, status: review.status, at: review.at }]
          : [],
    )
    .sort((a, b) => b.at - a.at);
  const todo =
    requested.length > 0 || renewing.length > 0
      ? ("review_request" as const)
      : history !== undefined && approved.length === 0 && closed.length === 0
        ? ("add_license" as const)
        : null;
  return { approved, requested, renewing, renewalDeclined, expired, closed, todo, history: history ?? null };
}

/**
 * Whether a pending membership application is an Rx application: any license
 * waits on staff, any current approval would grant Rx once membership is
 * approved, or any license was decided at or after `requestedAt`. Closed
 * licenses from an earlier application do not make a General reapplication Rx.
 */
export function applicationTypeOf(
  licenses: ReadonlyArray<License>,
  requestedAt: number,
  today: string,
): "rx" | "general" {
  const rx = licenses.some(
    (license) =>
      waitsOnStaff(license) ||
      isCurrent(license, today) ||
      license.review.at >= requestedAt,
  );
  return rx ? "rx" : "general";
}

/** Whether the client has active Rx approval: an approved membership and at least one current verified license. */
export function hasCurrentRxApproval(
  rx: RxStanding,
  membershipStatus: Membership["status"] | null | undefined,
): boolean {
  return membershipStatus === "approved" && rx.approved.length > 0;
}

/** A soonest approval ending within this many days counts as expiring soon. */
export const EXPIRING_DAYS = 30;

/**
 * The staff Rx worklists, as predicates over a client's standing. The WMS
 * overview counts them and the clients list can filter by them.
 */
export const RX_WORKLISTS = {
  /** A request or a renewal waits on staff. */
  requested: (rx: RxStanding) => rx.requested.length > 0 || rx.renewing.length > 0,
  /** Ordered Rx before, with nothing approved, requested, or closed by staff. */
  license_needed: (rx: RxStanding) => rx.todo === "add_license",
  /** An approved member whose soonest current approval ends within EXPIRING_DAYS. */
  expiring: (rx: RxStanding, today: string, membershipStatus?: Membership["status"] | null) =>
    (membershipStatus === undefined || membershipStatus === "approved") &&
    rx.approved.length > 0 &&
    rx.approved[0].expiresOn <= addDays(today, EXPIRING_DAYS),
  /** At least one verified license is past its expiry, even if another state is current. */
  expired: (rx: RxStanding) => rx.expired.length > 0,
} as const satisfies Record<string, (rx: RxStanding, today: string, membershipStatus?: Membership["status"] | null) => boolean>;
export type RxWorklist = keyof typeof RX_WORKLISTS;

/** When the oldest open request or renewal arrived, or undefined when none waits. The review queue finds them by this. */
export function oldestRequest(licenses: ReadonlyArray<License>): number | undefined {
  const times = licenses.flatMap((license) =>
    license.review.status === "requested" ? [license.review.at] : license.renewal && !license.renewal.declined ? [license.renewal.at] : [],
  );
  return times.length > 0 ? Math.min(...times) : undefined;
}

/** Orders that hold at least one line whose SKU is Rx. `lines` are sale lines only. */
export function rxHistoryOf<S>(
  lines: ReadonlyArray<{ orderId: string; orderedAt: number; skuId?: S }>,
  isRx: (skuId: S) => boolean,
): RxHistory | undefined {
  const orders = new Map<string, number>();
  for (const line of lines) {
    if (line.skuId !== undefined && isRx(line.skuId)) orders.set(line.orderId, line.orderedAt);
  }
  if (orders.size === 0) return undefined;
  return { orderCount: orders.size, lastOrderAt: Math.max(...orders.values()) };
}

/** The key prefix a caller may record documents under: a shopper's Clerk user id, or `staff`. */
export type DocumentOwner = { kind: "shopper"; clerkUserId: string } | { kind: "staff" };

function ownerSegment(owner: DocumentOwner): string {
  return owner.kind === "staff" ? "staff" : owner.clerkUserId.replace(/[^A-Za-z0-9_-]/g, "_");
}

export function documentKey(owner: DocumentOwner, id: string): string {
  return `license-documents/${ownerSegment(owner)}/${id}`;
}

function isDocumentType(type: string): type is LicenseDocumentType {
  return (LICENSE_DOCUMENT_TYPES as ReadonlyArray<string>).includes(type);
}

/** The upload a caller describes, before it has a key. Refuses a type or size the bucket does not take. */
export function parseUpload(input: { name: string; contentType: string; size: number }) {
  const name = input.name.trim().slice(0, DOCUMENT_NAME_MAX);
  if (name === "") refuse("invalid_document", "The file needs a name.");
  if (!isDocumentType(input.contentType)) refuse("invalid_document", "Upload a PDF, JPG, PNG, or WebP file.");
  if (!Number.isInteger(input.size) || input.size <= 0) refuse("invalid_document", "The file is empty.");
  if (input.size > LICENSE_DOCUMENT_MAX_BYTES) refuse("invalid_document", "The file is over 10 MB.");
  return { name, contentType: input.contentType, size: input.size };
}

const KEY = /^license-documents\/([A-Za-z0-9_-]+)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A recorded document, refused when its key lies outside the caller's prefix. */
export function parseDocument(document: LicenseDocument, owner: DocumentOwner): LicenseDocument {
  const match = KEY.exec(document.key);
  if (!match || match[1] !== ownerSegment(owner)) refuse("invalid_document", "That document was not uploaded by you.");
  return { key: document.key, ...parseUpload(document) };
}

function text(raw: string | undefined, max: number): string {
  return (raw ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

export function parseState(raw: string): string {
  const state = raw.trim().toUpperCase();
  if (!US_STATES.has(state)) refuse("invalid_state", "Choose the state that issued the license.");
  return state;
}

export function parseNumber(raw: string): string {
  const number = text(raw, NUMBER_MAX);
  if (number === "") refuse("invalid_number", "Enter the license number.");
  return number;
}

export function requireReason(raw: string): string {
  const reason = text(raw, TEXT_MAX);
  if (reason === "") refuse("reason_required", "Say why, so the client knows what to fix.");
  return reason;
}

function find(licenses: ReadonlyArray<License>, state: string): License | undefined {
  return licenses.find((license) => license.state === state);
}

/** The license as it stands, as a history record. */
function recordOf({ number, practitioner, document, review }: License): LicenseRecord {
  return { number, ...(practitioner ? { practitioner } : {}), ...(document ? { document } : {}), review };
}

/** A declined renewal as a history record. An unanswered one was never decided, so it leaves none. */
function declinedRenewal({ renewal }: License): LicenseRecord[] {
  if (!renewal?.declined) return [];
  const { number, practitioner, document, declined } = renewal;
  return [{ number, practitioner, ...(document ? { document } : {}), review: { status: "declined", ...declined } }];
}

/** `license` with `records` added to its history, oldest first. */
function withHistory(license: License, records: ReadonlyArray<LicenseRecord>): License {
  const { history: kept = [], ...rest } = license;
  const history = [...kept, ...records].sort((a, b) => a.review.at - b.review.at).slice(-HISTORY_MAX);
  return { ...rest, ...(history.length > 0 ? { history } : {}) };
}

/** `license` without its renewal. A declined renewal goes into history. */
function withoutRenewal(license: License): License {
  const { renewal: _renewal, ...rest } = license;
  return withHistory(rest, declinedRenewal(license));
}

/** `licenses` with `license` in its state's place, sorted by state. */
function swap(licenses: ReadonlyArray<License>, license: License): License[] {
  return [...licenses.filter((row) => row.state !== license.state), license].sort((a, b) => a.state.localeCompare(b.state));
}

/**
 * `licenses` with `next` in its state's place. The record it replaces goes
 * into history, except a request superseded by another request. A new review
 * always clears the renewal.
 */
function put(licenses: ReadonlyArray<License>, next: License): License[] {
  const found = find(licenses, next.state);
  const previous = found && withoutRenewal(found);
  const decided = previous && !(previous.review.status === "requested" && next.review.status === "requested");
  const { history: _history, renewal: _renewal, ...fields } = next;
  return swap(licenses, withHistory({ ...fields, history: previous?.history }, decided ? [recordOf(previous)] : []));
}

/** A document stays with its license while the number is unchanged. */
function carried(previous: License | undefined, number: string): LicenseDocument | undefined {
  return previous?.number === number ? previous.document : undefined;
}

function sameFields(a: License, b: License): boolean {
  return (
    a.number === b.number &&
    a.practitioner === b.practitioner &&
    a.document?.key === b.document?.key
  );
}

export type RequestInput = { state: string; number: string; practitioner: string; document?: LicenseDocument };

/**
 * A client user asks for Rx approval in one state. It replaces a requested,
 * declined, revoked, or expired entry for that state, and refuses while a
 * current verified license covers it. Null means nothing changed.
 */
export function requestLicense(
  licenses: ReadonlyArray<License>,
  input: RequestInput,
  review: { at: number; by: string },
  today: string,
): { licenses: License[]; license: License } | null {
  const state = parseState(input.state);
  const number = parseNumber(input.number);
  const practitioner = text(input.practitioner, PRACTITIONER_MAX);
  if (practitioner === "") refuse("invalid_practitioner", "Enter the licensed practitioner's name.");
  const previous = find(licenses, state);
  if (previous && isCurrent(previous, today)) {
    refuse("already_approved", `Prescription access for ${state} is already approved until ${previous.review.expiresOn}.`);
  }
  if (previous && pendingRenewal(previous)) {
    refuse("renewal_pending", `A renewed ${stateName(state)} license is already in review. Update that renewal instead.`);
  }
  const document = input.document ?? carried(previous, number);
  const next = {
    state,
    number,
    practitioner,
    ...(document ? { document } : {}),
    review: { status: "requested" as const, ...review },
  };
  if (previous?.review.status === "requested" && sameFields(previous, next)) return null;
  const written = put(licenses, next);
  return { licenses: written, license: find(written, state)! };
}

/**
 * Which revision of a state's license staff decided on: the `revisionOf` the
 * WMS showed, or null when it showed no license for the state. A staff
 * decision applies only to that revision.
 */
export type ReviewedAt = number | null;

/** Refuses when the state's license is no longer the revision staff reviewed. */
function requireReviewed(previous: License | undefined, reviewedAt: ReviewedAt): void {
  if ((previous ? revisionOf(previous) : null) !== reviewedAt) {
    refuse(
      "license_changed",
      "Not done: someone changed this license while your form was open. The row now shows the latest details. Check them and decide again.",
    );
  }
}

export type VerifyInput = {
  state: string;
  number: string;
  practitioner?: string;
  expiresOn: string;
  note?: string;
  document?: LicenseDocument;
  reviewedAt: ReviewedAt;
};

/**
 * Staff verify a requested license, or enter one they collected by phone or
 * email. Verifying a state that already has a license replaces it. Null means
 * the same verification is already recorded, so a retry converges. Refuses
 * when the state's license changed since staff reviewed it.
 */
export function verifyLicense(
  licenses: ReadonlyArray<License>,
  input: VerifyInput,
  review: { at: number; by: string },
  today: string,
): { licenses: License[]; license: VerifiedLicense } | null {
  const state = parseState(input.state);
  const number = parseNumber(input.number);
  if (!isDay(input.expiresOn)) refuse("invalid_expiry", "Enter the expiry date as YYYY-MM-DD.");
  if (input.expiresOn < today) refuse("expired", "That expiry date has passed. Check the license with the state board.");
  const previous = find(licenses, state);
  const practitioner = text(input.practitioner, PRACTITIONER_MAX) || (previous?.number === number ? previous.practitioner : undefined);
  const note = text(input.note, TEXT_MAX);
  const document = input.document ?? carried(previous, number);
  const next = {
    state,
    number,
    ...(practitioner ? { practitioner } : {}),
    ...(document ? { document } : {}),
    review: { status: "verified" as const, ...review, expiresOn: input.expiresOn, ...(note ? { note } : {}) },
  };
  if (
    previous?.review.status === "verified" &&
    sameFields(previous, next) &&
    previous.review.expiresOn === next.review.expiresOn &&
    previous.review.note === next.review.note
  ) {
    return null;
  }
  requireReviewed(previous, input.reviewedAt);
  const written = put(licenses, next);
  return { licenses: written, license: find(written, state) as VerifiedLicense };
}

/**
 * Staff close a license with a reason: decline answers a request, revoke ends
 * a verified license. Repeating the same answer changes nothing. Refuses when
 * the state's license changed since staff reviewed it.
 */
export function closeLicense(
  licenses: ReadonlyArray<License>,
  close: { status: "declined" | "revoked"; state: string; reason: string; reviewedAt: ReviewedAt },
  review: { at: number; by: string },
): { licenses: License[]; license: License } | null {
  const state = parseState(close.state);
  const reason = requireReason(close.reason);
  const previous = find(licenses, state);
  if (previous?.review.status === close.status && previous.review.reason === reason) return null;
  requireReviewed(previous, close.reviewedAt);
  const from = close.status === "declined" ? "requested" : "verified";
  if (previous?.review.status !== from) {
    refuse(
      close.status === "declined" ? "not_requested" : "not_verified",
      close.status === "declined" ? `No open request for ${state}.` : `No verified license for ${state}.`,
    );
  }
  const waiting = close.status === "revoked" ? pendingRenewal(previous) : null;
  const source = waiting
    ? swap(licenses, { ...previous, renewal: { ...waiting, declined: { ...review, reason } } })
    : licenses;
  const written = put(source, { ...previous, review: { status: close.status, ...review, reason } });
  return { licenses: written, license: find(written, state)! };
}

/**
 * A shopper sends the renewed license for a current approval, or updates an
 * unanswered renewal even after the prior approval has expired. Sending again
 * replaces a pending or declined renewal; updating an unanswered renewal with
 * the same number keeps its uploaded document unless replaced or explicitly
 * removed. Null means the same renewal already waits.
 */
export function renewLicense(
  licenses: ReadonlyArray<License>,
  input: RequestInput & { removeDocument?: boolean },
  sent: { at: number; by: string },
  today: string,
): { licenses: License[]; license: VerifiedLicense } | null {
  const state = parseState(input.state);
  const number = parseNumber(input.number);
  const practitioner = text(input.practitioner, PRACTITIONER_MAX);
  if (practitioner === "") refuse("invalid_practitioner", "Enter the licensed practitioner's name.");
  const current = find(licenses, state);
  const waiting = current ? pendingRenewal(current) : null;
  if (!current || (!isCurrent(current, today) && !waiting)) {
    refuse("not_current", `There is no current ${stateName(state)} approval to renew. Send the license as a new request.`);
  }
  const document =
    input.document ?? (!input.removeDocument && waiting?.number === number ? waiting.document : undefined);
  const renewal = { number, practitioner, ...(document ? { document } : {}), ...sent };
  if (waiting && waiting.number === number && waiting.practitioner === practitioner && waiting.document?.key === document?.key) {
    return null;
  }
  const license = { ...withoutRenewal(current), renewal } as VerifiedLicense;
  return { licenses: swap(licenses, license), license };
}

/**
 * Staff verify a pending renewal with its credential and document, and a new
 * expiry. The approval it renews goes into history. `number` corrects a typo
 * in the sent number. Null when the same verification is already recorded.
 */
export function verifyRenewal(
  licenses: ReadonlyArray<License>,
  input: { state: string; expiresOn: string; note?: string; number?: string; reviewedAt: ReviewedAt },
  review: { at: number; by: string },
  today: string,
): { licenses: License[]; license: VerifiedLicense } | null {
  const state = parseState(input.state);
  if (!isDay(input.expiresOn)) refuse("invalid_expiry", "Enter the expiry date as YYYY-MM-DD.");
  if (input.expiresOn < today) refuse("expired", "That expiry date has passed. Check the license with the state board.");
  const corrected = input.number === undefined ? undefined : parseNumber(input.number);
  const note = text(input.note, TEXT_MAX);
  const previous = find(licenses, state);
  const renewal = previous && pendingRenewal(previous);
  if (
    !renewal &&
    previous?.review.status === "verified" &&
    previous.review.expiresOn === input.expiresOn &&
    (previous.review.note ?? "") === note &&
    (corrected === undefined || corrected === previous.number)
  ) {
    return null;
  }
  requireReviewed(previous, input.reviewedAt);
  if (!renewal) refuse("no_renewal", `No renewed ${stateName(state)} license waits for review.`);
  const written = put(licenses, {
    state,
    number: corrected ?? renewal.number,
    practitioner: renewal.practitioner,
    ...(renewal.document ? { document: renewal.document } : {}),
    review: { status: "verified", ...review, expiresOn: input.expiresOn, ...(note ? { note } : {}) },
  });
  return { licenses: written, license: find(written, state) as VerifiedLicense };
}

/** Staff decline a pending renewal with a reason. The approval runs to its expiry. Repeating it changes nothing. */
export function declineRenewal(
  licenses: ReadonlyArray<License>,
  input: { state: string; reason: string; reviewedAt: ReviewedAt },
  review: { at: number; by: string },
): { licenses: License[]; license: VerifiedLicense } | null {
  const state = parseState(input.state);
  const reason = requireReason(input.reason);
  const previous = find(licenses, state);
  if (previous?.renewal?.declined?.reason === reason) return null;
  requireReviewed(previous, input.reviewedAt);
  const renewal = previous && pendingRenewal(previous);
  if (!renewal) refuse("no_renewal", `No renewed ${stateName(state)} license waits for review.`);
  const license = { ...previous, renewal: { ...renewal, declined: { ...review, reason } } } as VerifiedLicense;
  return { licenses: swap(licenses, license), license };
}

/** What a license is on `today`: its review, with a verified license past its expiry counted as expired. */
export type LicenseStatus = LicenseReview["status"] | "expired";

export function licenseStatus(license: License, today: string): LicenseStatus {
  return license.review.status === "verified" && license.review.expiresOn < today ? "expired" : license.review.status;
}

/** What linking a duplicate does with one state's license from the pending client. */
export type LicenseDisposition<L = License> =
  /** The target has no license for the state, so this one moves whole. */
  | { state: string; kind: "moves"; moving: L }
  /** Both hold one. Staff choose which stays; the other goes into its history. `suggested` keeps a current target approval. */
  | { state: string; kind: "conflict"; pending: L; target: L; suggested: "pending" | "target" };

export function licenseDispositions(source: ReadonlyArray<License>, target: ReadonlyArray<License>, today: string): LicenseDisposition[] {
  return [...source]
    .sort((a, b) => a.state.localeCompare(b.state))
    .map((moving) => {
      const held = find(target, moving.state);
      if (!held) return { state: moving.state, kind: "moves", moving };
      const pendingRenewing = pendingRenewal(moving) !== null;
      const targetRenewing = pendingRenewal(held) !== null;
      const suggested =
        pendingRenewing !== targetRenewing
          ? targetRenewing
            ? "target"
            : "pending"
          : isCurrent(held, today)
            ? "target"
            : "pending";
      return { state: moving.state, kind: "conflict", pending: moving, target: held, suggested };
    });
}

/** Staff's answer to one conflict, naming the revisions they compared. */
export type LicenseChoice = { state: string; keep: "pending" | "target"; pendingRevision: number; targetRevision: number };

const recordsOf = (license: License): LicenseRecord[] => [...(license.history ?? []), recordOf(license), ...declinedRenewal(license)];

function linkChanged(): never {
  refuse("license_changed", "These licenses changed while you were reviewing them. Check the states again before linking.");
}

/**
 * Linking a pending duplicate moves every one of its licenses to the target.
 * A state only the pending client holds moves whole. For a state both hold,
 * the license staff chose stays and the other goes into its history as whole
 * records. Refuses when a conflict has no choice, a choice names a state that
 * is not a conflict, or a revision changed since staff compared them.
 */
export function mergeLicenses(
  source: ReadonlyArray<License>,
  target: ReadonlyArray<License>,
  choices: ReadonlyArray<LicenseChoice>,
): License[] {
  const chosen = new Map(choices.map((choice) => [choice.state, choice]));
  if (chosen.size !== choices.length) linkChanged();
  const merged = new Map(target.map((license) => [license.state, license]));
  for (const moving of source) {
    const held = merged.get(moving.state);
    const choice = chosen.get(moving.state);
    chosen.delete(moving.state);
    if (!held) {
      if (choice) linkChanged();
      merged.set(moving.state, moving);
      continue;
    }
    if (!choice || choice.pendingRevision !== revisionOf(moving) || choice.targetRevision !== revisionOf(held)) linkChanged();
    const dropped = choice.keep === "target" ? moving : held;
    if (pendingRenewal(dropped) !== null) {
      refuse("renewal_waiting", `${moving.state} has a renewal waiting. Review it before linking.`);
    }
    merged.set(moving.state, choice.keep === "target" ? withHistory(held, recordsOf(moving)) : withHistory(moving, recordsOf(held)));
  }
  if (chosen.size > 0) linkChanged();
  return [...merged.values()].sort((a, b) => a.state.localeCompare(b.state));
}

/** The reason a shopper reads on an Rx request that closed with their membership application. */
export const MEMBERSHIP_DECLINED_RX_REASON =
  "Your membership application was declined. You can ask for prescription access again when you reapply.";

/** The reason a shopper reads on an Rx request that closed when staff ended an approved membership. */
export const MEMBERSHIP_REVOKED_RX_REASON =
  "Your membership was revoked, so open prescription requests were closed. They resume if your membership is reinstated or you reapply.";

/** Whether the state's request waits on the membership: a membership decision closed it, and nothing has replaced it since. */
export function isHeld(license: License): boolean {
  return (
    license.review.status === "declined" &&
    (license.review.cause === "membership" || isMembershipClosureReason(license.review.reason))
  );
}

/** Whether the state holds a pending renewal closed by a membership decision. */
export function isHeldRenewal(license: License): boolean {
  return (
    license.renewal?.declined !== undefined &&
    (license.renewal.declined.cause === "membership" || isMembershipClosureReason(license.renewal.declined.reason))
  );
}

/** Archives any membership-closed renewals into history so a re-approved practice does not carry a stale closure note. */
export function clearHeldRenewals(licenses: ReadonlyArray<License>): License[] | null {
  if (!licenses.some(isHeldRenewal)) return null;
  return licenses.map((license) => (isHeldRenewal(license) ? withoutRenewal(license) : license));
}

/**
 * Declining a membership declines its open Rx requests and pending renewals
 * too, so no request waits on staff for a practice they turned away. Null when
 * none was open.
 */
export function closeRequests(
  licenses: ReadonlyArray<License>,
  review: { at: number; by: string },
  reason: typeof MEMBERSHIP_DECLINED_RX_REASON | typeof MEMBERSHIP_REVOKED_RX_REASON,
): { licenses: License[]; states: string[] } | null {
  const open = licenses.filter(waitsOnStaff);
  if (open.length === 0) return null;
  const closed = open.reduce<License[]>((rows, license) => {
    if (license.review.status === "requested") {
      return put(rows, { ...license, review: { status: "declined", ...review, reason, cause: "membership" } });
    }
    const renewal = pendingRenewal(license);
    if (!renewal) return rows;
    return swap(rows, { ...license, renewal: { ...renewal, declined: { ...review, reason, cause: "membership" } } });
  }, [...licenses]);
  return { licenses: closed, states: open.map((license) => license.state) };
}

/** Who asked for the held request: the requester on its last request record. */
export function requesterOf(license: License): string | undefined {
  return [...(license.history ?? [])].reverse().find((record) => record.review.status === "requested")?.review.by;
}

/**
 * Reopens held requests and membership-closed renewals, with the same
 * credential and document. The closure goes into history. Refuses a state
 * that is not held. Null when `states` is empty.
 */
export function reopenHeld(
  licenses: ReadonlyArray<License>,
  states: ReadonlyArray<string>,
  at: number,
  by: (held: License) => string,
): { licenses: License[]; states: string[] } | null {
  const reopened = [...new Set(states.map(parseState))];
  if (reopened.length === 0) return null;
  const written = reopened.reduce<License[]>((rows, state) => {
    const held = find(rows, state);
    if (held && isHeld(held)) {
      return put(rows, { ...held, review: { status: "requested", at, by: by(held) } });
    }
    if (held && isHeldRenewal(held) && held.renewal) {
      const { declined: _declined, ...pending } = held.renewal;
      return swap(rows, { ...withoutRenewal(held), renewal: { ...pending, at } });
    }
    refuse("not_on_hold", `The ${stateName(state)} request is no longer on hold. Reload to see where it stands.`);
  }, [...licenses]);
  return { licenses: written, states: reopened };
}

/** What a shopper sees of a license: no keys, staff ids, or staff notes. */
export const shopperLicenseV = v.object({
  state: v.string(),
  number: v.string(),
  practitioner: v.union(v.string(), v.null()),
  document: v.union(v.object({ name: v.string() }), v.null()),
  review: v.union(
    v.object({ status: v.literal("requested"), at: v.number() }),
    v.object({ status: v.literal("verified"), at: v.number(), expiresOn: v.string() }),
    v.object({ status: v.literal("declined"), at: v.number(), reason: v.string(), cause: v.optional(v.literal("membership")) }),
    v.object({ status: v.literal("revoked"), at: v.number(), reason: v.string() }),
  ),
  renewal: v.union(
    v.null(),
    v.object({
      number: v.string(),
      practitioner: v.string(),
      document: v.union(v.object({ name: v.string() }), v.null()),
      at: v.number(),
      declined: v.union(
        v.null(),
        v.object({ at: v.number(), reason: v.string(), cause: v.optional(v.literal("membership")) }),
      ),
    }),
  ),
});
export type ShopperLicense = Infer<typeof shopperLicenseV>;

function shopperReview(review: LicenseReview): ShopperLicense["review"] {
  switch (review.status) {
    case "requested":
      return { status: review.status, at: review.at };
    case "verified":
      return { status: review.status, at: review.at, expiresOn: review.expiresOn };
    case "declined":
      return { status: review.status, at: review.at, reason: review.reason, ...(review.cause ? { cause: review.cause } : {}) };
    case "revoked":
      return { status: review.status, at: review.at, reason: review.reason };
  }
}

export function shopperLicense(license: License): ShopperLicense {
  const { renewal } = license;
  return {
    state: license.state,
    number: license.number,
    practitioner: license.practitioner ?? null,
    document: license.document ? { name: license.document.name } : null,
    review: shopperReview(license.review),
    renewal: renewal
      ? {
          number: renewal.number,
          practitioner: renewal.practitioner,
          document: renewal.document ? { name: renewal.document.name } : null,
          at: renewal.at,
          declined: renewal.declined
            ? {
                at: renewal.declined.at,
                reason: renewal.declined.reason,
                ...(renewal.declined.cause ? { cause: renewal.declined.cause } : {}),
              }
            : null,
        }
      : null,
  };
}

/**
 * What staff see of a license, its renewal and past records included. A
 * decision sends back `revision`, and a document's key opens it through
 * `licenseDocuments.viewUrl`.
 */
export function staffLicense(license: License) {
  const { renewal } = license;
  return {
    state: license.state,
    number: license.number,
    practitioner: license.practitioner ?? null,
    document: license.document ?? null,
    review: license.review,
    revision: revisionOf(license),
    renewal: renewal
      ? {
          number: renewal.number,
          practitioner: renewal.practitioner,
          document: renewal.document ?? null,
          at: renewal.at,
          by: renewal.by,
          declined: renewal.declined ?? null,
        }
      : null,
    history: (license.history ?? []).map((record) => ({
      number: record.number ?? null,
      practitioner: record.practitioner ?? null,
      document: record.document ?? null,
      review: record.review,
    })),
  };
}
export type StaffLicense = ReturnType<typeof staffLicense>;
