import { describe, expect, it } from "vitest";

import type { RxStanding, StaffLicense } from "@ths/backend/licenses";

import {
  RX_FILTERS,
  RX_FILTER_IDS,
  byState,
  decidedText,
  fileSize,
  licensesToReview,
  rxBadges,
  rxFilterOf,
  rxOrders,
  rxSentence,
  type RxFilter,
} from "./rx-approval";

const TODAY = "2026-12-03";
/** Noon UTC, so the local day is Nov 3 from UTC-11 to UTC+11. */
const NOV_3 = Date.UTC(2026, 10, 3, 12);
const OCT_1 = Date.UTC(2026, 9, 1, 12);

function standing(over: Partial<RxStanding>): RxStanding {
  return { approved: [], requested: [], expired: [], closed: [], todo: null, history: null, ...over };
}

const CLIENTS: Record<string, RxStanding> = {
  none: standing({}),
  approved: standing({ approved: [{ state: "TX", expiresOn: "2027-06-30" }] }),
  expiresIn30: standing({
    approved: [{ state: "TX", expiresOn: "2027-01-02" }],
  }),
  expiresIn31: standing({
    approved: [{ state: "TX", expiresOn: "2027-01-03" }],
  }),
  requested: standing({ requested: ["CA"], todo: "review_request" }),
  approvedAndRequested: standing({
    approved: [{ state: "TX", expiresOn: "2027-06-30" }],
    requested: ["CA"],
    todo: "review_request",
  }),
  neededOld: standing({
    todo: "add_license",
    history: { orderCount: 3, lastOrderAt: OCT_1 },
  }),
  neededNew: standing({
    todo: "add_license",
    history: { orderCount: 12, lastOrderAt: NOV_3 },
  }),
  declinedWithHistory: standing({
    closed: [{ state: "CO", status: "declined", at: NOV_3 }],
    history: { orderCount: 2, lastOrderAt: NOV_3 },
  }),
  expiredOld: standing({
    expired: [{ state: "TX", expiresOn: "2026-10-31" }],
  }),
  expiredNew: standing({
    expired: [{ state: "OK", expiresOn: "2026-11-30" }],
  }),
};

function kept(filter: RxFilter): string[] {
  const { keep, order } = RX_FILTERS[filter];
  const rows = Object.entries(CLIENTS).filter(([, rx]) => keep(rx, TODAY));
  if (order) rows.sort(([, a], [, b]) => order.compare(a, b));
  return rows.map(([name]) => name);
}

describe("RX_FILTERS", () => {
  it("lists the filters in the order staff see them", () => {
    expect(RX_FILTER_IDS.map((id) => RX_FILTERS[id].label)).toEqual([
      "Any",
      "Rx approved",
      "Rx requests",
      "License needed",
      "Expiring soon",
      "Expired",
      "No current Rx approval",
    ]);
  });

  it("keeps every client under Any", () => {
    expect(kept("any")).toEqual(Object.keys(CLIENTS));
  });

  it("splits clients into approved and not approved", () => {
    expect(kept("approved")).toEqual([
      "approved",
      "expiresIn30",
      "expiresIn31",
      "approvedAndRequested",
    ]);
    expect(kept("not_approved")).toEqual([
      "none",
      "requested",
      "neededOld",
      "neededNew",
      "declinedWithHistory",
      "expiredOld",
      "expiredNew",
    ]);
  });

  it("keeps a request whether or not another state is approved", () => {
    expect(kept("requested")).toEqual(["requested", "approvedAndRequested"]);
  });

  it("sorts License needed by last Rx order, newest first", () => {
    expect(kept("license_needed")).toEqual(["neededNew", "neededOld"]);
  });

  it("counts an expiry 30 days out as expiring, and 31 days out as not", () => {
    expect(kept("expiring")).toEqual(["expiresIn30"]);
  });

  it("lists lapsed approvals under Expired, most recently expired first", () => {
    expect(kept("expired")).toEqual(["expiredNew", "expiredOld"]);
    expect(RX_FILTERS.expired.order?.caption).toBe(
      "most recently expired first",
    );
  });

  it("reads the URL value, and falls back to Any", () => {
    expect(rxFilterOf("license_needed")).toBe("license_needed");
    expect(rxFilterOf("expiring")).toBe("expiring");
    expect(rxFilterOf(null)).toBe("any");
    expect(rxFilterOf("toString")).toBe("any");
  });
});

describe("rxBadges", () => {
  it("names approved states and flags a near expiry", () => {
    expect(
      rxBadges(
        standing({
          approved: [
            { state: "TX", expiresOn: "2027-01-02" },
            { state: "OK", expiresOn: "2028-01-31" },
          ],
        }),
        TODAY,
      ),
    ).toEqual([
      { label: "Rx TX, OK", tone: "positive" },
      { label: "TX expires Jan 2, 2027", tone: "caution" },
    ]);
    expect(rxBadges(CLIENTS.expiresIn30, TODAY)).toEqual([
      { label: "Rx TX", tone: "positive" },
      { label: "Expires Jan 2, 2027", tone: "caution" },
    ]);
  });

  it("shows the to-dos and nothing for a client without Rx", () => {
    expect(rxBadges(CLIENTS.requested, TODAY)).toEqual([
      { label: "Rx requested", tone: "caution" },
    ]);
    expect(rxBadges(CLIENTS.neededNew, TODAY)).toEqual([
      { label: "License needed", tone: "caution" },
    ]);
    expect(rxBadges(CLIENTS.none, TODAY)).toEqual([]);
  });

  it("never leaves a closed Rx state blank", () => {
    expect(rxBadges(CLIENTS.expiredNew, TODAY)).toEqual([
      { label: "OK expired Nov 30", tone: "caution" },
    ]);
    expect(rxBadges(CLIENTS.declinedWithHistory, TODAY)).toEqual([
      { label: "CO declined", tone: "neutral" },
    ]);
    expect(
      rxBadges(
        standing({
          approved: [{ state: "OK", expiresOn: "2027-06-30" }],
          closed: [{ state: "TX", status: "revoked", at: NOV_3 }],
        }),
        TODAY,
      ),
    ).toEqual([
      { label: "Rx OK", tone: "positive" },
      { label: "TX revoked", tone: "critical" },
    ]);
  });
});

describe("byState", () => {
  it("keeps rows in state order whatever order they were saved in", () => {
    const rows = [{ state: "TX" }, { state: "CO" }, { state: "OK" }];
    expect(byState(rows).map((row) => row.state)).toEqual(["CO", "OK", "TX"]);
    expect(rows[0].state).toBe("TX");
  });
});

describe("fileSize", () => {
  it("writes sizes the way the shop does", () => {
    expect(fileSize(405)).toBe("405 B");
    expect(fileSize(2048)).toBe("2 KB");
    expect(fileSize(1.4 * 1024 * 1024)).toBe("1.4 MB");
  });
});

describe("decidedText", () => {
  const names = (by: string) => (by === "user_ana" ? "Ana" : by);

  it("says what staff decided in one line", () => {
    expect(
      decidedText(
        "TX",
        { status: "verified", at: NOV_3, by: "user_ana", expiresOn: "2027-12-31" },
        names,
        TODAY,
      ),
    ).toBe("TX verified until Dec 31, 2027 by Ana");
    expect(
      decidedText(
        "TX",
        { status: "verified", at: OCT_1, by: "user_ana", expiresOn: "2026-11-30" },
        names,
        TODAY,
      ),
    ).toBe("TX expired Nov 30");
    expect(
      decidedText(
        "CO",
        { status: "declined", at: NOV_3, by: "user_ana", reason: "Not on the board." },
        names,
        TODAY,
      ),
    ).toBe("CO declined: Not on the board.");
  });
});

describe("rxOrders", () => {
  it("counts Rx orders and the last one", () => {
    expect(rxOrders({ orderCount: 12, lastOrderAt: NOV_3 }, TODAY)).toBe(
      "12 Rx orders, last Nov 3",
    );
    expect(rxOrders({ orderCount: 1, lastOrderAt: NOV_3 }, "2027-02-01")).toBe(
      "1 Rx order, last Nov 3, 2026",
    );
  });
});

describe("rxSentence", () => {
  const names = (by: string) => (by === "user_ana" ? "Ana" : by);
  const license = (over: Partial<StaffLicense>): StaffLicense => ({
    state: "TX",
    number: "TX-1",
    practitioner: null,
    document: null,
    review: { status: "requested", at: NOV_3, by: "a@clinic.test" },
    history: [],
    ...over,
  });

  it("names the state, expiry, and who verified it", () => {
    expect(
      rxSentence(
        CLIENTS.approved,
        [
          license({
            review: {
              status: "verified",
              at: NOV_3,
              by: "user_ana",
              expiresOn: "2027-06-30",
            },
          }),
        ],
        names,
        TODAY,
      ),
    ).toBe("Rx approved for TX until Jun 30, 2027, verified by Ana on Nov 3.");
  });

  it("leads a License needed client with its Rx orders", () => {
    expect(rxSentence(CLIENTS.neededNew, [], names, TODAY)).toBe(
      "Ordered Rx before: 12 orders, last on Nov 3. Add their license so they can keep ordering Rx.",
    );
  });

  it("says how the last license ended when nothing is current", () => {
    expect(rxSentence(CLIENTS.none, [], names, TODAY)).toBe(
      "Not Rx approved. No license on file.",
    );
    expect(rxSentence(CLIENTS.expiredNew, [], names, TODAY)).toBe(
      "Not Rx approved. The OK license expired on Nov 30. Check the state board for the renewed expiry, then renew the license.",
    );
    expect(rxSentence(CLIENTS.declinedWithHistory, [], names, TODAY)).toBe(
      "Not Rx approved. The CO request was declined on Nov 3.",
    );
  });

  it("drops \"yet\" when a waiting request follows a closed state", () => {
    const asked = license({ state: "OK" });
    expect(rxSentence(CLIENTS.requested, [asked], names, TODAY)).toBe(
      "Not Rx approved yet. They asked for CA on Nov 3. Check the license with the state board, then verify or decline it.",
    );
    expect(
      rxSentence(
        standing({
          requested: ["OK"],
          closed: [{ state: "TX", status: "revoked", at: NOV_3 }],
          todo: "review_request",
        }),
        [asked],
        names,
        TODAY,
      ),
    ).toBe(
      "Not Rx approved. They asked for OK on Nov 3. TX was revoked on Nov 3. Check the license with the state board, then verify or decline it.",
    );
  });
});

describe("licensesToReview", () => {
  const status = (value: "requested" | "verified" | "declined") => ({
    review: { status: value },
  });

  it("counts each waiting license, and the ones on a new application", () => {
    expect(
      licensesToReview([
        {
          kind: "membership",
          licenses: [status("requested"), status("requested"), status("verified")],
        },
        { kind: "membership", licenses: [status("declined")] },
        { kind: "rx_request" },
        { kind: "rx_request" },
        { kind: "pricing" },
        { kind: "join_request" },
      ]),
    ).toEqual({ total: 4, onApplication: 2 });
  });

  it("counts nothing for an empty queue", () => {
    expect(licensesToReview([])).toEqual({ total: 0, onApplication: 0 });
  });
});
