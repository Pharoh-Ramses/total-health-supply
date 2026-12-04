import {
  RX_WORKLISTS,
  type LicenseReview,
  type RxStanding,
  type RxWorklist,
  type StaffLicense,
} from "@ths/backend/licenses";

export type RxFilter =
  | "any"
  | "approved"
  | RxWorklist
  | "not_approved";

type Filter = {
  label: string;
  /** A line under the filter when its label alone could mislead. */
  hint?: string;
  keep: (rx: RxStanding, today: string) => boolean;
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
  approved: { label: "Rx approved", keep: (rx) => rx.approved.length > 0 },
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
    keep: (rx) => rx.approved.length === 0,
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

export type RxBadge = {
  label: string;
  tone: "positive" | "caution" | "critical" | "neutral";
};

/** What the clients list and the client header show about Rx approval, closed states included. */
export function rxBadges(rx: RxStanding, today: string): RxBadge[] {
  const badges: RxBadge[] = [];
  if (rx.approved.length > 0) {
    badges.push({
      label: `Rx ${rx.approved.map((approval) => approval.state).join(", ")}`,
      tone: "positive",
    });
  }
  if (RX_WORKLISTS.expiring(rx, today)) {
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
  if (rx.requested.length > 0)
    badges.push({ label: "Rx requested", tone: "caution" });
  if (rx.todo === "add_license")
    badges.push({ label: "License needed", tone: "caution" });
  for (const { state, expiresOn } of rx.expired) {
    badges.push({
      label: `${state} expired ${calendarDay(expiresOn, today)}`,
      tone: "caution",
    });
  }
  for (const { state, status } of rx.closed) {
    badges.push({
      label: `${state} ${status}`,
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
      licenses: ReadonlyArray<{ review: Pick<LicenseReview, "status"> }>;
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
        (license) => license.review.status === "requested",
      ).length;
    } else if (item.kind === "rx_request") {
      members += 1;
    }
  }
  return { total: onApplication + members, onApplication };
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

/** "405 B", "2 KB", "1.4 MB", the same as the shop's document input. */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
      return `${state} declined: ${review.reason}`;
    case "revoked":
      return `${state} revoked: ${review.reason}`;
  }
}

/** How the most recent approval or request ended, such as "TX was revoked on Dec 3.", or null when none did. */
function lastEnded(
  rx: RxStanding,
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
    return {
      text:
        closed.status === "revoked"
          ? `${closed.state} was revoked on ${on}.`
          : `The ${closed.state} request was declined on ${on}.`,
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
): string {
  const waiting =
    rx.requested.length > 0
      ? ` A request for ${listed(rx.requested)} waits on review.`
      : "";
  if (rx.approved.length === 1) {
    const { state, expiresOn } = rx.approved[0];
    const review = licenses.find((license) => license.state === state)?.review;
    const by =
      review?.status === "verified"
        ? `, verified by ${nameOf(review.by)} on ${eventDay(review.at, today)}`
        : "";
    return `Rx approved for ${state} until ${calendarDay(expiresOn, today)}${by}.${waiting}`;
  }
  if (rx.approved.length > 1) {
    return `Rx approved for ${listed(rx.approved.map(({ state, expiresOn }) => `${state} until ${calendarDay(expiresOn, today)}`))}.${waiting}`;
  }
  if (rx.todo === "add_license" && rx.history) {
    const { orderCount, lastOrderAt } = rx.history;
    return `Ordered Rx before: ${orderCount.toLocaleString()} ${orderCount === 1 ? "order" : "orders"}, last on ${eventDay(lastOrderAt, today)}. Add their license so they can keep ordering Rx.`;
  }
  const ended = lastEnded(rx, today);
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
