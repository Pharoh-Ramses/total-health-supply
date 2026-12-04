import { describe, expect, it } from "vitest";

import type { RxStanding, StaffLicense } from "@ths/backend/licenses";

import {
  RX_FILTERS,
  RX_FILTER_IDS,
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
    history: { orderCount: 2, lastOrderAt: NOV_3 },
  }),
};

function kept(filter: RxFilter): string[] {
  const { keep, order } = RX_FILTERS[filter];
  const rows = Object.entries(CLIENTS).filter(([, rx]) => keep(rx, TODAY));
  if (order) rows.sort(([, a], [, b]) => order(a, b));
  return rows.map(([name]) => name);
}

describe("RX_FILTERS", () => {
  it("lists the filters in the order staff see them", () => {
    expect(RX_FILTER_IDS.map((id) => RX_FILTERS[id].label)).toEqual([
      "Any",
      "Approved",
      "Requested",
      "License needed",
      "Expiring in 30 days",
      "Not approved",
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
    expect(rxBadges(CLIENTS.declinedWithHistory, TODAY)).toEqual([]);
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
    ).toBe("Rx approved for TX until 2027-06-30, verified by Ana on Nov 3.");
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
    expect(
      rxSentence(
        CLIENTS.none,
        [
          license({
            review: {
              status: "verified",
              at: OCT_1,
              by: "user_ana",
              expiresOn: "2026-11-30",
            },
          }),
        ],
        names,
        TODAY,
      ),
    ).toBe("Not Rx approved. The TX license expired on 2026-11-30.");
  });
});
