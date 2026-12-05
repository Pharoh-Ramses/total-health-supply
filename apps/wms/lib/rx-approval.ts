import {
  MEMBERSHIP_REVOKED_RX_REASON,
  RX_WORKLISTS,
  hasCurrentRxApproval,
  type LicenseReview,
  type RxStanding,
  type RxWorklist,
  type StaffLicense,
} from "@ths/backend/licenses";

import { stateName } from "./us-states";

export type MembershipStatus = "pending" | "approved" | "declined" | null;

export type RxFilter =
  | "any"
  | "approved"
  | RxWorklist
  | "not_approved";

type Filter = {
  label: string;
  /** A line under the filter when its label alone could mislead. */
  hint?: string;
  keep: (
    rx: RxStanding,
    today: string,
    membershipStatus: MembershipStatus,
  ) => boolean;
  /** Replaces the directory's order while the filter is on, with the words the result line uses for it. */
  order?: { caption: string; compare: (a: RxStanding, b: RxStanding) => number };
};

/**
 * The clients list's Rx filters, as predicates over the standing, in the order
 * staff see them. The four worklists are the backend's own predicates, so the
 * overview counts and these filters always agree.
 */
export const RX_FILTERS: Record<RxFilter, Filter> = {
  any: { label: "Any", keep: () => true },
  approved: {
    label: "Rx approved",
    keep: (rx, _today, membershipStatus) =>
      hasCurrentRxApproval(rx, membershipStatus),
  },
  requested: {
    label: "Rx requests",
    hint: "Clients with a license waiting on review, including pending applications.",
    keep: RX_WORKLISTS.requested,
  },
  license_needed: {
    label: "License needed",
    keep: RX_WORKLISTS.license_needed,
    order: {
      caption: "most recent Rx order first",
      compare: (a, b) =>
        (b.history?.lastOrderAt ?? 0) - (a.history?.lastOrderAt ?? 0),
    },
  },
  expiring: {
    label: "Expiring soon",
    keep: RX_WORKLISTS.expiring,
    order: {
      caption: "soonest expiry first",
      compare: (a, b) =>
        (a.approved[0]?.expiresOn ?? "").localeCompare(
          b.approved[0]?.expiresOn ?? "",
        ),
    },
  },
  expired: {
    label: "Expired",
    keep: RX_WORKLISTS.expired,
    order: {
      caption: "most recently expired first",
      compare: (a, b) =>
        (b.expired[0]?.expiresOn ?? "").localeCompare(
          a.expired[0]?.expiresOn ?? "",
        ),
    },
  },
  not_approved: {
    label: "No current Rx approval",
    keep: (rx, _today, membershipStatus) =>
      !hasCurrentRxApproval(rx, membershipStatus),
  },
};

export const RX_FILTER_IDS = Object.keys(RX_FILTERS) as RxFilter[];

/** The worklists the overview counts, in the order it lists them. */
export const RX_WORKLIST_IDS = Object.keys(RX_WORKLISTS) as RxWorklist[];

export function rxFilterOf(raw: string | null): RxFilter {
  return RX_FILTER_IDS.find((id) => id === raw) ?? "any";
}

const MONTH_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const MONTH_DAY_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** A YYYY-MM-DD day as "Jan 3", with the year when it is not `today`'s year. */
export function calendarDay(day: string, today: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const format =
    day.slice(0, 4) === today.slice(0, 4) ? MONTH_DAY : MONTH_DAY_YEAR;
  return format.format(new Date(Date.UTC(year, month - 1, date)));
}

/** When something happened, as the viewer's local day: "Nov 3", or "Nov 3, 2025" in another year than `today`. */
export function eventDay(at: number, today: string): string {
  const date = new Date(at);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(String(date.getFullYear()) === today.slice(0, 4)
      ? {}
      : { year: "numeric" }),
  });
}

/** "12 Rx orders, last Nov 3". */
export function rxOrders(
  history: NonNullable<RxStanding["history"]>,
  today: string,
): string {
  const { orderCount, lastOrderAt } = history;
  return `${orderCount.toLocaleString()} Rx ${orderCount === 1 ? "order" : "orders"}, last ${eventDay(lastOrderAt, today)}`;
}

/** Whether a declined review was closed by a membership decision, not a license review. */
export function isMembershipClosure(
  review: LicenseReview,
): review is Extract<LicenseReview, { status: "declined" }> & {
  cause: "membership";
} {
  return review.status === "declined" && review.cause === "membership";
}

/** Whether a membership-closure reason describes a revocation rather than a decline. */
export function isRevokedReason(reason: string): boolean {
  return reason === MEMBERSHIP_REVOKED_RX_REASON || /\brevoked\b/i.test(reason);
}

function membershipClosureVerb(reason: string): "revoked" | "declined" {
  return isRevokedReason(reason) ? "revoked" : "declined";
}

/** Whether the license has a renewal waiting on staff. */
export function hasPendingRenewal(
  license: Pick<StaffLicense, "renewal">,
): boolean {
  return license.renewal !== null && license.renewal.declined === null;
}

export type RxBadge = {
  label: string;
  tone: "positive" | "caution" | "critical" | "neutral";
  title?: string;
  ariaLabel?: string;
};

function membershipQualification(
  membershipStatus: Exclude<MembershipStatus, "approved">,
): string {
  switch (membershipStatus) {
    case "pending":
      return "membership pending";
    case "declined":
      return "membership declined";
    case null:
      return "no membership";
  }
}

/** What the clients list and the client header show about Rx approval, closed states included. */
export function rxBadges(
  rx: RxStanding,
  today: string,
  membershipStatus: MembershipStatus,
): RxBadge[] {
  const badges: RxBadge[] = [];
  if (rx.approved.length > 0) {
    const states = rx.approved.map((approval) => approval.state).join(", ");
    if (membershipStatus === "approved") {
      const fullNames = rx.approved
        .map((approval) => stateName(approval.state))
        .join(", ");
      const label =
        rx.approved.length === 1
          ? `Rx: ${stateName(rx.approved[0].state)}`
          : `Rx: ${states}`;
      badges.push({
        label,
        tone: "positive",
        title: `Rx approved in ${fullNames}`,
        ariaLabel: `Rx approved in ${fullNames}`,
      });
    } else {
      badges.push({
        label: `${states} verified · ${membershipQualification(membershipStatus)}`,
        tone: "neutral",
      });
    }
  }
  if (RX_WORKLISTS.expiring(rx, today, membershipStatus)) {
    const soon = rx.approved[0];
    const when = calendarDay(soon.expiresOn, today);
    badges.push({
      label:
        rx.approved.length > 1
          ? `${soon.state} expires ${when}`
          : `Expires ${when}`,
      tone: "caution",
    });
  }
  if (rx.requested.length > 0) {
    badges.push({ label: "Rx requested", tone: "caution" });
  }
  for (const state of rx.renewing) {
    badges.push({ label: `${state} renewal`, tone: "caution" });
  }
  if (rx.todo === "add_license") {
    badges.push({ label: "License needed", tone: "caution" });
  }
  for (const { state, expiresOn } of rx.expired) {
    badges.push({
      label: `${state} expired ${calendarDay(expiresOn, today)}`,
      tone: "caution",
    });
  }
  for (const { state, status, cause } of rx.closed) {
    badges.push({
      label: cause === "membership" ? `${state} closed` : `${state} ${status}`,
      tone: status === "revoked" ? "critical" : "neutral",
    });
  }
  return badges;
}

/** License rows in state order, so a row stays in place after staff act on it. */
export function byState<T extends { state: string }>(licenses: readonly T[]): T[] {
  return [...licenses].sort((a, b) => a.state.localeCompare(b.state));
}

type QueueEntry =
  | {
      kind: "membership";
      licenses: ReadonlyArray<{
        review: Pick<LicenseReview, "status">;
        renewal?: { declined: unknown } | null;
      }>;
    }
  | { kind: "rx_request" | "pricing" | "join_request" };

/**
 * Licenses waiting on staff across the review queue. `onApplication` counts
 * those on a new application, decided on its membership card; the rest are
 * member Rx requests.
 */
export function licensesToReview(queue: ReadonlyArray<QueueEntry>): {
  total: number;
  onApplication: number;
} {
  let onApplication = 0;
  let members = 0;
  for (const item of queue) {
    if (item.kind === "membership") {
      onApplication += item.licenses.filter(
        (license) =>
          license.review.status === "requested" ||
          (license.renewal != null && license.renewal.declined == null),
      ).length;
    } else if (item.kind === "rx_request") {
      members += 1;
    }
  }
  return { total: onApplication + members, onApplication };
}

/** Exact card counts for the Overview Rx licenses tile's direct queue links. */
export function rxQueueCounts(
  queue: ReadonlyArray<
    | { kind: "membership"; applicationType: "rx" | "general" }
    | { kind: "rx_request" | "pricing" | "join_request" }
  >,
): { rxRequests: number; rxApplications: number } {
  let rxRequests = 0;
  let rxApplications = 0;
  for (const item of queue) {
    if (item.kind === "rx_request") {
      rxRequests += 1;
    } else if (item.kind === "membership" && item.applicationType === "rx") {
      rxApplications += 1;
    }
  }
  return { rxRequests, rxApplications };
}

/**
 * Surviving queue card keys in focus preference order after `removedKey`
 * leaves the visible list: following cards first, then preceding cards nearest-first.
 */
export function nextCardCandidates(
  keys: readonly string[],
  removedKey: string,
): string[] {
  const index = keys.indexOf(removedKey);
  if (index === -1) return [...keys];
  return [...keys.slice(index + 1), ...keys.slice(0, index).reverse()];
}

/** "TX", "TX and OK", "TX, OK, and CO". */
export function listed(items: readonly string[]): string {
  return items.length < 3
    ? items.join(" and ")
    : `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

/** Whether a license counts as expired: verified, with its last valid day before `today`. */
export function isExpired(review: LicenseReview, today: string): boolean {
  return review.status === "verified" && review.expiresOn < today;
}

type Revisioned = Pick<StaffLicense, "revision" | "review" | "renewal">;

/** The revision of a license that a staff decision applies to. */
export function revisionOf(license: Pick<StaffLicense, "revision">): number {
  return license.revision;
}

/** Who wrote the license's current revision: a staff user id or a shopper email. */
export function revisionBy(
  license: Pick<StaffLicense, "review" | "renewal">,
): string {
  return (
    license.renewal?.declined?.by ?? license.renewal?.by ?? license.review.by
  );
}

/**
 * What a license card shows, given the license live now, the one staff last
 * saw, and the revision last written by this card instance (if any). Changes
 * from anyone else — including another tab signed into the same staff account
 * — wait until staff ask for them, so a decision never applies to a version
 * they did not see. A closed/revoked row that had no decision buttons open
 * updates immediately (such as approving a declined membership reopening its
 * held Rx requests).
 */
export function shownLicense<T extends Revisioned>(
  live: T,
  seen: T,
  ownRevision: number | null = null,
): { license: T; changed: boolean } {
  const actionable =
    seen.review.status === "requested" || seen.review.status === "verified";
  const changed =
    actionable &&
    revisionOf(live) !== revisionOf(seen) &&
    revisionOf(live) !== ownRevision;
  return { license: changed ? seen : live, changed };
}

/** Whether any earlier history record carries a license number or practitioner differing from the current license. */
export function historyDiffersFromCurrent(
  license: Pick<StaffLicense, "number" | "practitioner" | "history">,
): boolean {
  return license.history.some(
    (record) =>
      (record.number !== null || record.practitioner !== null) &&
      (record.number !== license.number ||
        (record.practitioner ?? null) !== (license.practitioner ?? null)),
  );
}

export type PreparedHistoryRow = {
  record: StaffLicense["history"][number];
  showCredential: boolean;
  showDocument: boolean;
};

/**
 * Earlier reviews ordered newest-first, hiding duplicate document actions when
 * the key matches the next newer record (starting from the renewal if present,
 * else the current license) and omitting repeated credential lines that match
 * the current license.
 */
export function prepareHistoryRows(
  license: Pick<
    StaffLicense,
    "number" | "practitioner" | "document" | "renewal" | "history"
  >,
): PreparedHistoryRow[] {
  const earlier = [...license.history].reverse();
  return earlier.map((record, index) => {
    const newerDocKey =
      index === 0
        ? (license.renewal?.document?.key ?? license.document?.key ?? null)
        : (earlier[index - 1].document?.key ?? null);
    const sameDoc =
      record.document !== null &&
      (record.document.key === newerDocKey ||
        (index === 0 && record.document.key === (license.document?.key ?? null)));
    const sameCredential =
      record.number === license.number &&
      (record.practitioner ?? null) === (license.practitioner ?? null);
    const hasCredential =
      record.number !== null || record.practitioner !== null;
    return {
      record,
      showCredential: hasCredential && !sameCredential,
      showDocument: record.document !== null && !sameDoc,
    };
  });
}

/** Plain-language summary of a declined or membership-closed renewal. */
export function declinedRenewalText(
  declined: NonNullable<NonNullable<StaffLicense["renewal"]>["declined"]>,
  nameOf: (by: string) => string,
  today: string,
): string {
  const on = eventDay(declined.at, today);
  if (declined.cause === "membership") {
    const how = isRevokedReason(declined.reason) ? "revoked" : "declined";
    return `Renewal closed when membership was ${how} · ${on} by ${nameOf(declined.by)}`;
  }
  return `Renewal declined ${on} by ${nameOf(declined.by)}: ${declined.reason}`;
}

/** "405 B", "2 KB", "1.4 MB", the same as the shop's document input. */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** One review event in plain words, for the license row and its history. */
export function reviewText(
  review: LicenseReview,
  nameOf: (by: string) => string,
  today: string,
): string {
  const on = eventDay(review.at, today);
  switch (review.status) {
    case "requested":
      return `Requested ${on} by ${review.by}`;
    case "verified":
      return `Verified ${on} by ${nameOf(review.by)}, valid through ${calendarDay(review.expiresOn, today)}${review.note ? `. Checked: ${review.note}` : ""}`;
    case "declined":
      if (isMembershipClosure(review)) {
        return `Closed ${on} when ${nameOf(review.by)} ${membershipClosureVerb(review.reason)} the membership`;
      }
      return `Declined ${on} by ${nameOf(review.by)}: ${review.reason}`;
    case "revoked":
      return `Revoked ${on} by ${nameOf(review.by)}: ${review.reason}`;
  }
}

/** A license staff already decided, in one line: "TX verified until Dec 31, 2027 by Ana". */
export function decidedText(
  state: string,
  review: Exclude<LicenseReview, { status: "requested" }>,
  nameOf: (by: string) => string,
  today: string,
): string {
  switch (review.status) {
    case "verified":
      return isExpired(review, today)
        ? `${state} expired ${calendarDay(review.expiresOn, today)}`
        : `${state} verified until ${calendarDay(review.expiresOn, today)} by ${nameOf(review.by)}`;
    case "declined":
      if (isMembershipClosure(review)) {
        return membershipClosureVerb(review.reason) === "revoked"
          ? `${state} closed when the membership was revoked`
          : `${state} closed with the membership decline`;
      }
      return `${state} declined: ${review.reason}`;
    case "revoked":
      return `${state} revoked: ${review.reason}`;
  }
}

/** The id of a member's Rx request card, so a link can land on it. */
export function rxRequestAnchor(clientId: string, state: string): string {
  return `rx-${clientId}-${state}`;
}

/** Link straight to a client's state card in the Rx requests queue. */
export function rxRequestHref(clientId: string, state: string): string {
  return `/requests?show=rx_request#${rxRequestAnchor(clientId, state)}`;
}

/** Success banner after approving a membership, noting any held Rx requests it reopened. */
export function approvedMembershipText(
  clientName: string,
  rxReopened: readonly string[],
): string {
  if (rxReopened.length === 0) return `${clientName} is now a member.`;
  const requests = rxReopened.length === 1 ? "request is" : "requests are";
  return `${clientName} is now a member. Its ${listed(rxReopened)} Rx ${requests} back in review.`;
}

/** How the most recent approval or request ended, such as "TX was revoked on Dec 3.", or null when none did. */
function lastEnded(
  rx: RxStanding,
  licenses: readonly StaffLicense[],
  today: string,
): { text: string; expired: boolean } | null {
  const closed = rx.closed[0];
  const expired = rx.expired[0];
  // An expiry ends with its day, so it counts from the end of that day.
  const expiredAt = expired
    ? Date.parse(`${expired.expiresOn}T23:59:59Z`)
    : -Infinity;
  if (closed && closed.at >= expiredAt) {
    const on = eventDay(closed.at, today);
    if (closed.status === "revoked") {
      return { text: `${closed.state} was revoked on ${on}.`, expired: false };
    }
    if (closed.cause === "membership") {
      const states = rx.closed
        .filter((row) => row.cause === "membership" && row.at === closed.at)
        .map((row) => row.state)
        .sort();
      const target = states.length > 0 ? states : [closed.state];
      const review = licenses.find(
        (license) => license.state === closed.state,
      )?.review;
      const revoked =
        review &&
        isMembershipClosure(review) &&
        membershipClosureVerb(review.reason) === "revoked";
      const noun = target.length === 1 ? "request" : "requests";
      return {
        text: revoked
          ? `The ${listed(target)} ${noun} closed when the membership was revoked on ${on}.`
          : `The ${listed(target)} ${noun} closed with the membership decline on ${on}.`,
        expired: false,
      };
    }
    return {
      text: `The ${closed.state} request was declined on ${on}.`,
      expired: false,
    };
  }
  return expired
    ? {
        text: `The ${expired.state} license expired on ${calendarDay(expired.expiresOn, today)}.`,
        expired: true,
      }
    : null;
}

/**
 * The client's Rx standing in one sentence. `nameOf` turns a review's `by`
 * into a staff name.
 */
export function rxSentence(
  rx: RxStanding,
  licenses: readonly StaffLicense[],
  nameOf: (by: string) => string,
  today: string,
  membershipStatus: MembershipStatus,
): string {
  const waitingParts: string[] = [];
  if (rx.requested.length > 0) {
    waitingParts.push(`A request for ${listed(rx.requested)} waits on review.`);
  }
  if (rx.renewing.length > 0) {
    waitingParts.push(`A renewal for ${listed(rx.renewing)} waits on review.`);
  }
  const waiting = waitingParts.length > 0 ? ` ${waitingParts.join(" ")}` : "";
  const expiredTail =
    rx.expired.length > 0
      ? ` ${listed(rx.expired.map(({ state, expiresOn }) => `${state} expired ${calendarDay(expiresOn, today)}`))}.`
      : "";

  if (rx.approved.length > 0) {
    if (membershipStatus === "approved") {
      if (rx.approved.length === 1) {
        const { state, expiresOn } = rx.approved[0];
        const review = licenses.find(
          (license) => license.state === state,
        )?.review;
        const by =
          review?.status === "verified"
            ? `, verified by ${nameOf(review.by)} on ${eventDay(review.at, today)}`
            : "";
        return `Rx approved for ${state} until ${calendarDay(expiresOn, today)}${by}.${expiredTail}${waiting}`;
      }
      return `Rx approved for ${listed(rx.approved.map(({ state, expiresOn }) => `${state} until ${calendarDay(expiresOn, today)}`))}.${expiredTail}${waiting}`;
    }

    const tail =
      membershipStatus === "pending"
        ? "membership pending. Rx starts once you approve the membership."
        : membershipStatus === "declined"
          ? "membership declined. No Rx access while the membership is declined."
          : "no membership. Rx requires an approved membership.";

    if (rx.approved.length === 1) {
      const { state, expiresOn } = rx.approved[0];
      const review = licenses.find(
        (license) => license.state === state,
      )?.review;
      const by =
        review?.status === "verified"
          ? ` by ${nameOf(review.by)} on ${eventDay(review.at, today)}`
          : "";
      return `${state} verified until ${calendarDay(expiresOn, today)}${by} · ${tail}${expiredTail}${waiting}`;
    }
    return `${listed(rx.approved.map(({ state, expiresOn }) => `${state} until ${calendarDay(expiresOn, today)}`))} verified · ${tail}${expiredTail}${waiting}`;
  }

  if (rx.todo === "add_license" && rx.history) {
    const { orderCount, lastOrderAt } = rx.history;
    return `Ordered Rx before: ${orderCount.toLocaleString()} ${orderCount === 1 ? "order" : "orders"}, last on ${eventDay(lastOrderAt, today)}. Add their license so they can keep ordering Rx.`;
  }
  const ended = lastEnded(rx, licenses, today);
  if (rx.requested.length > 0) {
    const first = licenses.find(
      (license) => license.review.status === "requested",
    );
    const on = first ? ` on ${eventDay(first.review.at, today)}` : "";
    const asked = `They asked for ${listed(rx.requested)}${on}.`;
    const check =
      "Check the license with the state board, then verify or decline it.";
    return ended
      ? `Not Rx approved. ${asked} ${ended.text} ${check}`
      : `Not Rx approved yet. ${asked} ${check}`;
  }
  if (!ended) return "Not Rx approved. No license on file.";
  // Only an expiry is staff's to act on; after a decline or revoke the practice asks again.
  return ended.expired
    ? `Not Rx approved. ${ended.text} Check the state board for the renewed expiry, then renew the license.`
    : `Not Rx approved. ${ended.text}`;
}
