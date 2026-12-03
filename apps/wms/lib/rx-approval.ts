import {
  addDays,
  type LicenseReview,
  type RxStanding,
  type StaffLicense,
} from "@ths/backend/licenses";

/** A soonest expiry within this many days puts a client under "Expiring in 30 days". */
export const EXPIRING_DAYS = 30;

type Approval = RxStanding["approved"][number];

/** The soonest approved license when it ends within EXPIRING_DAYS of `today`. */
function expiring(rx: RxStanding, today: string): Approval | null {
  const soonest = rx.approved[0];
  return soonest && soonest.expiresOn <= addDays(today, EXPIRING_DAYS)
    ? soonest
    : null;
}

export type RxFilter =
  | "any"
  | "approved"
  | "requested"
  | "license_needed"
  | "expiring"
  | "not_approved";

/**
 * The clients list's Rx filters, as predicates over the standing. `order`
 * replaces the directory's order while the filter is on.
 */
export const RX_FILTERS: Record<
  RxFilter,
  {
    label: string;
    keep: (rx: RxStanding, today: string) => boolean;
    order?: (a: RxStanding, b: RxStanding) => number;
  }
> = {
  any: { label: "Any", keep: () => true },
  approved: { label: "Approved", keep: (rx) => rx.approved.length > 0 },
  requested: { label: "Requested", keep: (rx) => rx.requested.length > 0 },
  license_needed: {
    label: "License needed",
    keep: (rx) => rx.todo === "add_license",
    order: (a, b) =>
      (b.history?.lastOrderAt ?? 0) - (a.history?.lastOrderAt ?? 0),
  },
  expiring: {
    label: "Expiring in 30 days",
    keep: (rx, today) => expiring(rx, today) !== null,
    order: (a, b) =>
      (a.approved[0]?.expiresOn ?? "").localeCompare(
        b.approved[0]?.expiresOn ?? "",
      ),
  },
  not_approved: {
    label: "Not approved",
    keep: (rx) => rx.approved.length === 0,
  },
};

export const RX_FILTER_IDS = Object.keys(RX_FILTERS) as RxFilter[];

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

export type RxBadge = { label: string; tone: "positive" | "caution" };

/** What the clients list and the client header show about Rx approval. */
export function rxBadges(rx: RxStanding, today: string): RxBadge[] {
  const badges: RxBadge[] = [];
  if (rx.approved.length > 0) {
    badges.push({
      label: `Rx ${rx.approved.map((approval) => approval.state).join(", ")}`,
      tone: "positive",
    });
  }
  const soon = expiring(rx, today);
  if (soon) {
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
  return badges;
}

function listed(items: string[]): string {
  return items.length < 3
    ? items.join(" and ")
    : `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

/** Whether a license counts as expired: verified, with its last valid day before `today`. */
export function isExpired(review: LicenseReview, today: string): boolean {
  return review.status === "verified" && review.expiresOn < today;
}

/** "2 KB", "1.4 MB". */
export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
    return `Rx approved for ${state} until ${expiresOn}${by}.${waiting}`;
  }
  if (rx.approved.length > 1) {
    return `Rx approved for ${listed(rx.approved.map(({ state, expiresOn }) => `${state} until ${expiresOn}`))}.${waiting}`;
  }
  if (rx.todo === "add_license" && rx.history) {
    const { orderCount, lastOrderAt } = rx.history;
    return `Ordered Rx before: ${orderCount.toLocaleString()} ${orderCount === 1 ? "order" : "orders"}, last on ${eventDay(lastOrderAt, today)}. Add their license so they can keep ordering Rx.`;
  }
  if (rx.requested.length > 0) {
    const first = licenses.find(
      (license) => license.review.status === "requested",
    );
    const on = first ? ` on ${eventDay(first.review.at, today)}` : "";
    return `Not Rx approved yet. They asked for ${listed(rx.requested)}${on}. Check the license with the state board, then verify or decline it.`;
  }
  // Nothing current and nothing waiting: say how the most recent license ended.
  const latest = [...licenses].sort((a, b) => b.review.at - a.review.at)[0];
  if (!latest) return "Not Rx approved. No license on file.";
  const { review, state } = latest;
  switch (review.status) {
    case "verified":
      return `Not Rx approved. The ${state} license expired on ${review.expiresOn}.`;
    case "declined":
      return `Not Rx approved. The ${state} request was declined on ${eventDay(review.at, today)}.`;
    case "revoked":
      return `Not Rx approved. ${state} was revoked on ${eventDay(review.at, today)}.`;
    case "requested":
      return "Not Rx approved.";
  }
}
