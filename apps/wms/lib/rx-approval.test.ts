import { describe, expect, it } from "vitest";

import {
  MEMBERSHIP_DECLINED_RX_REASON,
  MEMBERSHIP_REVOKED_RX_REASON,
  type RxStanding,
  type StaffLicense,
} from "@ths/backend/licenses";

import {
  RX_FILTERS,
  RX_FILTER_IDS,
  approvedMembershipText,
  byState,
  decidedText,
  declinedRenewalText,
  fileSize,
  historyDiffersFromCurrent,
  isRevokedReason,
  licensesToReview,
  nextCardCandidates,
  prepareHistoryRows,
  reviewText,
  revisionBy,
  revisionOf,
  rxBadges,
  rxFilterOf,
  rxOrders,
  rxQueueCounts,
  rxRequestHref,
  rxSentence,
  shownLicense,
  type MembershipStatus,
  type RxFilter,
} from "./rx-approval";

const TODAY = "2026-12-03";
/** Noon UTC, so the local day is Nov 3 from UTC-11 to UTC+11. */
const NOV_3 = Date.UTC(2026, 10, 3, 12);
const DEC_4 = Date.UTC(2026, 11, 4, 12);
const OCT_1 = Date.UTC(2026, 9, 1, 12);

function standing(over: Partial<RxStanding>): RxStanding {
  return {
    approved: [],
    requested: [],
    renewing: [],
    renewalDeclined: [],
    expired: [],
    closed: [],
    todo: null,
    history: null,
    ...over,
  };
}

function staffLicense(over: Partial<StaffLicense> = {}): StaffLicense {
  const review = over.review ?? {
    status: "requested" as const,
    at: NOV_3,
    by: "a@clinic.test",
  };
  const renewal = over.renewal ?? null;
  const revision =
    over.revision ?? renewal?.declined?.at ?? renewal?.at ?? review.at;
  return {
    state: "TX",
    number: "TX-1",
    practitioner: null,
    document: null,
    review,
    revision,
    renewal,
    history: [],
    ...over,
  };
}

const CLIENTS: Record<
  string,
  { rx: RxStanding; membership: MembershipStatus }
> = {
  none: { rx: standing({}), membership: "approved" },
  approved: {
    rx: standing({ approved: [{ state: "TX", expiresOn: "2027-06-30" }] }),
    membership: "approved",
  },
  verifiedPending: {
    rx: standing({ approved: [{ state: "TX", expiresOn: "2027-01-02" }] }),
    membership: "pending",
  },
  verifiedDeclined: {
    rx: standing({ approved: [{ state: "TX", expiresOn: "2027-01-02" }] }),
    membership: "declined",
  },
  expiresIn30: {
    rx: standing({ approved: [{ state: "TX", expiresOn: "2027-01-02" }] }),
    membership: "approved",
  },
  expiresIn31: {
    rx: standing({ approved: [{ state: "TX", expiresOn: "2027-01-03" }] }),
    membership: "approved",
  },
  requested: {
    rx: standing({ requested: ["CA"], todo: "review_request" }),
    membership: "approved",
  },
  renewing: {
    rx: standing({
      approved: [{ state: "TX", expiresOn: "2027-06-30" }],
      renewing: ["TX"],
      todo: "review_request",
    }),
    membership: "approved",
  },
  approvedAndRequested: {
    rx: standing({
      approved: [{ state: "TX", expiresOn: "2027-06-30" }],
      requested: ["CA"],
      todo: "review_request",
    }),
    membership: "approved",
  },
  approvedAndExpired: {
    rx: standing({
      approved: [{ state: "OK", expiresOn: "2027-06-30" }],
      expired: [{ state: "TX", expiresOn: "2026-11-15" }],
    }),
    membership: "approved",
  },
  neededOld: {
    rx: standing({
      todo: "add_license",
      history: { orderCount: 3, lastOrderAt: OCT_1 },
    }),
    membership: "approved",
  },
  neededNew: {
    rx: standing({
      todo: "add_license",
      history: { orderCount: 12, lastOrderAt: NOV_3 },
    }),
    membership: "approved",
  },
  declinedWithHistory: {
    rx: standing({
      closed: [{ state: "CO", status: "declined", at: NOV_3 }],
      history: { orderCount: 2, lastOrderAt: NOV_3 },
    }),
    membership: "approved",
  },
  expiredOld: {
    rx: standing({ expired: [{ state: "TX", expiresOn: "2026-10-31" }] }),
    membership: "approved",
  },
  expiredNew: {
    rx: standing({ expired: [{ state: "OK", expiresOn: "2026-11-30" }] }),
    membership: "approved",
  },
};

function kept(filter: RxFilter): string[] {
  const { keep, order } = RX_FILTERS[filter];
  const rows = Object.entries(CLIENTS).filter(([, row]) =>
    keep(row.rx, TODAY, row.membership),
  );
  if (order) rows.sort(([, a], [, b]) => order.compare(a.rx, b.rx));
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

  it("requires an approved membership for Rx approved and excludes pending or declined members", () => {
    expect(kept("approved")).toEqual([
      "approved",
      "expiresIn30",
      "expiresIn31",
      "renewing",
      "approvedAndRequested",
      "approvedAndExpired",
    ]);
    expect(kept("not_approved")).toEqual([
      "none",
      "verifiedPending",
      "verifiedDeclined",
      "requested",
      "neededOld",
      "neededNew",
      "declinedWithHistory",
      "expiredOld",
      "expiredNew",
    ]);
  });

  it("keeps requests and renewals under Rx requests", () => {
    expect(kept("requested")).toEqual([
      "requested",
      "renewing",
      "approvedAndRequested",
    ]);
  });

  it("sorts License needed by last Rx order, newest first", () => {
    expect(kept("license_needed")).toEqual(["neededNew", "neededOld"]);
  });

  it("counts an expiry 30 days out only for approved members", () => {
    expect(kept("expiring")).toEqual(["expiresIn30"]);
  });

  it("lists any lapsed state under Expired even when another state is current, most recently expired first", () => {
    expect(kept("expired")).toEqual([
      "expiredNew",
      "approvedAndExpired",
      "expiredOld",
    ]);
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
  it("names approved states and flags a near expiry for approved members", () => {
    expect(
      rxBadges(
        standing({
          approved: [
            { state: "TX", expiresOn: "2027-01-02" },
            { state: "OK", expiresOn: "2028-01-31" },
          ],
        }),
        TODAY,
        "approved",
      ),
    ).toEqual([
      {
        label: "Rx: TX, OK",
        tone: "positive",
        title: "Rx approved in Texas, Oklahoma",
        ariaLabel: "Rx approved in Texas, Oklahoma",
      },
      { label: "TX expires Jan 2, 2027", tone: "caution" },
    ]);
    expect(rxBadges(CLIENTS.expiresIn30.rx, TODAY, "approved")).toEqual([
      {
        label: "Rx: Texas",
        tone: "positive",
        title: "Rx approved in Texas",
        ariaLabel: "Rx approved in Texas",
      },
      { label: "Expires Jan 2, 2027", tone: "caution" },
    ]);
  });

  it("qualifies verified licenses when membership is not approved", () => {
    expect(rxBadges(CLIENTS.verifiedPending.rx, TODAY, "pending")).toEqual([
      { label: "TX verified · membership pending", tone: "neutral" },
    ]);
    expect(rxBadges(CLIENTS.verifiedDeclined.rx, TODAY, "declined")).toEqual([
      { label: "TX verified · membership declined", tone: "neutral" },
    ]);
    expect(rxBadges(CLIENTS.approved.rx, TODAY, null)).toEqual([
      { label: "TX verified · no membership", tone: "neutral" },
    ]);
  });

  it("shows pending renewals and expired states alongside current states", () => {
    expect(rxBadges(CLIENTS.renewing.rx, TODAY, "approved")).toEqual([
      {
        label: "Rx: Texas",
        tone: "positive",
        title: "Rx approved in Texas",
        ariaLabel: "Rx approved in Texas",
      },
      { label: "TX renewal", tone: "caution" },
    ]);
    expect(rxBadges(CLIENTS.approvedAndExpired.rx, TODAY, "approved")).toEqual([
      {
        label: "Rx: Oklahoma",
        tone: "positive",
        title: "Rx approved in Oklahoma",
        ariaLabel: "Rx approved in Oklahoma",
      },
      { label: "TX expired Nov 15", tone: "caution" },
    ]);
  });

  it("shows the to-dos and nothing for a client without Rx", () => {
    expect(rxBadges(CLIENTS.requested.rx, TODAY, "approved")).toEqual([
      { label: "Rx requested", tone: "caution" },
    ]);
    expect(rxBadges(CLIENTS.neededNew.rx, TODAY, "approved")).toEqual([
      { label: "License needed", tone: "caution" },
    ]);
    expect(rxBadges(CLIENTS.none.rx, TODAY, "approved")).toEqual([]);
  });

  it("renders membership-closed requests as neutral closed badges", () => {
    expect(
      rxBadges(
        standing({
          closed: [
            {
              state: "CO",
              status: "declined",
              at: DEC_4,
              cause: "membership",
            },
          ],
        }),
        TODAY,
        "declined",
      ),
    ).toEqual([{ label: "CO closed", tone: "neutral" }]);
  });

  it("never leaves a closed Rx state blank", () => {
    expect(rxBadges(CLIENTS.expiredNew.rx, TODAY, "approved")).toEqual([
      { label: "OK expired Nov 30", tone: "caution" },
    ]);
    expect(rxBadges(CLIENTS.declinedWithHistory.rx, TODAY, "approved")).toEqual(
      [{ label: "CO declined", tone: "neutral" }],
    );
    expect(
      rxBadges(
        standing({
          approved: [{ state: "OK", expiresOn: "2027-06-30" }],
          closed: [{ state: "TX", status: "revoked", at: NOV_3 }],
        }),
        TODAY,
        "approved",
      ),
    ).toEqual([
      {
        label: "Rx: Oklahoma",
        tone: "positive",
        title: "Rx approved in Oklahoma",
        ariaLabel: "Rx approved in Oklahoma",
      },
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

describe("reviewText and decidedText", () => {
  const names = (by: string) =>
    by === "user_ana" ? "Ana" : by === "user_admin" ? "Test Admin" : by;

  it("says what staff decided in one line", () => {
    expect(
      decidedText(
        "TX",
        {
          status: "verified",
          at: NOV_3,
          by: "user_ana",
          expiresOn: "2027-12-31",
        },
        names,
        TODAY,
      ),
    ).toBe("TX verified until Dec 31, 2027 by Ana");
    expect(
      decidedText(
        "TX",
        {
          status: "verified",
          at: OCT_1,
          by: "user_ana",
          expiresOn: "2026-11-30",
        },
        names,
        TODAY,
      ),
    ).toBe("TX expired Nov 30");
    expect(
      decidedText(
        "CO",
        {
          status: "declined",
          at: NOV_3,
          by: "user_ana",
          reason: "Not on the board.",
        },
        names,
        TODAY,
      ),
    ).toBe("CO declined: Not on the board.");
  });

  it("describes membership-driven closures as closed rather than declined", () => {
    const declineClosure = {
      status: "declined" as const,
      at: DEC_4,
      by: "user_admin",
      reason: MEMBERSHIP_DECLINED_RX_REASON,
      cause: "membership" as const,
    };
    const revokeClosure = {
      status: "declined" as const,
      at: DEC_4,
      by: "user_admin",
      reason: MEMBERSHIP_REVOKED_RX_REASON,
      cause: "membership" as const,
    };

    expect(reviewText(declineClosure, names, TODAY)).toBe(
      "Closed Dec 4 when Test Admin declined the membership",
    );
    expect(decidedText("CO", declineClosure, names, TODAY)).toBe(
      "CO closed with the membership decline",
    );

    expect(reviewText(revokeClosure, names, TODAY)).toBe(
      "Closed Dec 4 when Test Admin revoked the membership",
    );
    expect(decidedText("CO", revokeClosure, names, TODAY)).toBe(
      "CO closed when the membership was revoked",
    );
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

  it("names the state, expiry, and who verified it for an approved member", () => {
    expect(
      rxSentence(
        CLIENTS.approved.rx,
        [
          staffLicense({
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
        "approved",
      ),
    ).toBe("Rx approved for TX until Jun 30, 2027, verified by Ana on Nov 3.");
  });

  it("qualifies verified licenses when membership is pending or declined", () => {
    const verified = [
      staffLicense({
        review: {
          status: "verified",
          at: NOV_3,
          by: "user_ana",
          expiresOn: "2027-01-02",
        },
      }),
    ];
    expect(
      rxSentence(CLIENTS.verifiedPending.rx, verified, names, TODAY, "pending"),
    ).toBe(
      "TX verified until Jan 2, 2027 by Ana on Nov 3 · membership pending. Rx starts once you approve the membership.",
    );
    expect(
      rxSentence(
        CLIENTS.verifiedDeclined.rx,
        verified,
        names,
        TODAY,
        "declined",
      ),
    ).toBe(
      "TX verified until Jan 2, 2027 by Ana on Nov 3 · membership declined. No Rx access while the membership is declined.",
    );
  });

  it("mentions pending renewals and expired states alongside active approvals", () => {
    expect(
      rxSentence(
        CLIENTS.renewing.rx,
        [
          staffLicense({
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
        "approved",
      ),
    ).toBe(
      "Rx approved for TX until Jun 30, 2027, verified by Ana on Nov 3. A renewal for TX waits on review.",
    );
    expect(
      rxSentence(
        CLIENTS.approvedAndExpired.rx,
        [
          staffLicense({
            state: "OK",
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
        "approved",
      ),
    ).toBe(
      "Rx approved for OK until Jun 30, 2027, verified by Ana on Nov 3. TX expired Nov 15.",
    );
  });

  it("leads a License needed client with its Rx orders", () => {
    expect(
      rxSentence(CLIENTS.neededNew.rx, [], names, TODAY, "approved"),
    ).toBe(
      "Ordered Rx before: 12 orders, last on Nov 3. Add their license so they can keep ordering Rx.",
    );
  });

  it("says how the last license ended, including membership closures", () => {
    expect(rxSentence(CLIENTS.none.rx, [], names, TODAY, "approved")).toBe(
      "Not Rx approved. No license on file.",
    );
    expect(
      rxSentence(CLIENTS.expiredNew.rx, [], names, TODAY, "approved"),
    ).toBe(
      "Not Rx approved. The OK license expired on Nov 30. Check the state board for the renewed expiry, then renew the license.",
    );
    expect(
      rxSentence(CLIENTS.declinedWithHistory.rx, [], names, TODAY, "approved"),
    ).toBe("Not Rx approved. The CO request was declined on Nov 3.");
    expect(
      rxSentence(
        standing({
          closed: [
            {
              state: "CO",
              status: "declined",
              at: DEC_4,
              cause: "membership",
            },
          ],
        }),
        [
          staffLicense({
            state: "CO",
            review: {
              status: "declined",
              at: DEC_4,
              by: "user_ana",
              reason: MEMBERSHIP_DECLINED_RX_REASON,
              cause: "membership",
            },
          }),
        ],
        names,
        TODAY,
        "declined",
      ),
    ).toBe(
      "Not Rx approved. The CO request closed with the membership decline on Dec 4.",
    );
  });

  it('drops "yet" when a waiting request follows a closed state', () => {
    const asked = staffLicense({ state: "OK" });
    expect(
      rxSentence(CLIENTS.requested.rx, [asked], names, TODAY, "approved"),
    ).toBe(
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
        "approved",
      ),
    ).toBe(
      "Not Rx approved. They asked for OK on Nov 3. TX was revoked on Nov 3. Check the license with the state board, then verify or decline it.",
    );
  });
});

describe("licensesToReview", () => {
  const status = (value: "requested" | "verified" | "declined") => ({
    review: { status: value },
    renewal: null,
  });

  it("counts each waiting license and renewal, and the ones on a new application", () => {
    expect(
      licensesToReview([
        {
          kind: "membership",
          licenses: [
            status("requested"),
            status("requested"),
            {
              review: { status: "verified" },
              renewal: { declined: null },
            },
            status("verified"),
          ],
        },
        { kind: "membership", licenses: [status("declined")] },
        { kind: "rx_request" },
        { kind: "rx_request" },
        { kind: "pricing" },
        { kind: "join_request" },
      ]),
    ).toEqual({ total: 5, onApplication: 3 });
  });

  it("counts nothing for an empty queue", () => {
    expect(licensesToReview([])).toEqual({ total: 0, onApplication: 0 });
  });
});

describe("shownLicense", () => {
  const asked = staffLicense({
    state: "TX",
    number: "TX-1",
    review: { status: "requested", at: NOV_3, by: "a@clinic.test" },
  });

  it("shows the live license while its revision is the one staff saw", () => {
    const live = {
      ...asked,
      history: [
        {
          number: "TX-0",
          practitioner: null,
          document: null,
          review: asked.review,
        },
      ],
    };
    expect(shownLicense(live, { ...asked, history: [] }, null)).toEqual({
      license: live,
      changed: false,
    });
  });

  it("keeps what staff saw when someone else changed the license", () => {
    const updated = staffLicense({
      ...asked,
      number: "TX-2",
      review: { ...asked.review, at: NOV_3 + 60_000 },
      revision: NOV_3 + 60_000,
    });
    expect(shownLicense(updated, asked, null)).toEqual({
      license: asked,
      changed: true,
    });
  });

  it("shows this tab's own decision at once, and holds another tab's write even by the same staff user", () => {
    const verified = staffLicense({
      ...asked,
      review: {
        status: "verified",
        at: NOV_3 + 60_000,
        by: "user_ana",
        expiresOn: "2027-12-31",
      },
      revision: NOV_3 + 60_000,
    });
    // Same tab recorded the returned revision.
    expect(shownLicense(verified, asked, NOV_3 + 60_000)).toEqual({
      license: verified,
      changed: false,
    });
    // Another tab using the same staff account has no matching ownRevision.
    expect(shownLicense(verified, asked, null)).toEqual({
      license: asked,
      changed: true,
    });
    // An older ownRevision does not suppress a newer write.
    expect(shownLicense(verified, asked, NOV_3)).toEqual({
      license: asked,
      changed: true,
    });
  });

  it("tracks renewals and renewal declines through revision and revisionBy", () => {
    const verified = staffLicense({
      review: {
        status: "verified",
        at: NOV_3,
        by: "user_ana",
        expiresOn: "2027-12-31",
      },
      revision: NOV_3,
    });
    const withRenewal = staffLicense({
      ...verified,
      renewal: {
        number: "TX-2",
        practitioner: "Dr. Ana",
        document: null,
        at: DEC_4,
        by: "a@clinic.test",
        declined: null,
      },
      revision: DEC_4,
    });
    // Even though Ana verified the underlying license, the renewal came from the shopper.
    expect(revisionOf(withRenewal)).toBe(DEC_4);
    expect(revisionBy(withRenewal)).toBe("a@clinic.test");
    expect(shownLicense(withRenewal, verified, NOV_3)).toEqual({
      license: verified,
      changed: true,
    });

    const declinedRenewal = staffLicense({
      ...withRenewal,
      renewal: {
        ...withRenewal.renewal!,
        declined: {
          at: DEC_4 + 60_000,
          by: "user_ana",
          reason: "File unreadable.",
        },
      },
      revision: DEC_4 + 60_000,
    });
    expect(revisionBy(declinedRenewal)).toBe("user_ana");
    expect(shownLicense(declinedRenewal, withRenewal, DEC_4 + 60_000)).toEqual({
      license: declinedRenewal,
      changed: false,
    });
    expect(shownLicense(declinedRenewal, withRenewal, null)).toEqual({
      license: withRenewal,
      changed: true,
    });
  });

  it("updates immediately when a closed/non-actionable license reopens", () => {
    const closed = staffLicense({
      state: "AZ",
      review: {
        status: "declined",
        at: NOV_3,
        by: "user_ana",
        reason: MEMBERSHIP_DECLINED_RX_REASON,
        cause: "membership",
      },
      revision: NOV_3,
    });
    const reopened = staffLicense({
      state: "AZ",
      review: { status: "requested", at: DEC_4, by: "shopper@clinic.test" },
      revision: DEC_4,
    });
    expect(shownLicense(reopened, closed, null)).toEqual({
      license: reopened,
      changed: false,
    });
  });
});

describe("approvedMembershipText and rxRequestHref", () => {
  it("names reopened Rx requests when approving a declined client", () => {
    expect(approvedMembershipText("Acme Clinic", [])).toBe(
      "Acme Clinic is now a member.",
    );
    expect(approvedMembershipText("Acme Clinic", ["CO"])).toBe(
      "Acme Clinic is now a member. Its CO Rx request is back in review.",
    );
    expect(approvedMembershipText("Acme Clinic", ["CO", "TX"])).toBe(
      "Acme Clinic is now a member. Its CO and TX Rx requests are back in review.",
    );
    expect(rxRequestHref("c1", "CO")).toBe("/requests?show=rx_request#rx-c1-CO");
  });

  it("names all states closed together by a membership decline in rxSentence", () => {
    const closedTx = staffLicense({
      state: "TX",
      review: {
        status: "declined",
        at: DEC_4,
        by: "user_ana",
        reason: MEMBERSHIP_DECLINED_RX_REASON,
        cause: "membership",
      },
      revision: DEC_4,
    });
    const closedCo = staffLicense({
      state: "CO",
      review: {
        status: "declined",
        at: DEC_4,
        by: "user_ana",
        reason: MEMBERSHIP_DECLINED_RX_REASON,
        cause: "membership",
      },
      revision: DEC_4,
    });
    const rx: RxStanding = {
      approved: [],
      requested: [],
      renewing: [],
      renewalDeclined: [],
      expired: [],
      closed: [
        { state: "CO", status: "declined", at: DEC_4, cause: "membership" },
        { state: "TX", status: "declined", at: DEC_4, cause: "membership" },
      ],
      todo: null,
      history: null,
    };
    expect(rxSentence(rx, [closedCo, closedTx], () => "Ana", TODAY, "declined")).toBe(
      "Not Rx approved. The CO and TX requests closed with the membership decline on Dec 4.",
    );
  });
});

describe("declinedRenewalText and isRevokedReason", () => {
  const names = (by: string) => (by === "user_admin" ? "Test Admin" : by);

  it("renders membership-closed renewals neutrally instead of as declined renewals", () => {
    expect(isRevokedReason(MEMBERSHIP_REVOKED_RX_REASON)).toBe(true);
    expect(isRevokedReason(MEMBERSHIP_DECLINED_RX_REASON)).toBe(false);

    expect(
      declinedRenewalText(
        {
          at: DEC_4,
          by: "user_admin",
          reason: MEMBERSHIP_REVOKED_RX_REASON,
          cause: "membership",
        },
        names,
        TODAY,
      ),
    ).toBe("Renewal closed when membership was revoked · Dec 4 by Test Admin");

    expect(
      declinedRenewalText(
        {
          at: DEC_4,
          by: "user_admin",
          reason: MEMBERSHIP_DECLINED_RX_REASON,
          cause: "membership",
        },
        names,
        TODAY,
      ),
    ).toBe("Renewal closed when membership was declined · Dec 4 by Test Admin");

    expect(
      declinedRenewalText(
        {
          at: DEC_4,
          by: "user_admin",
          reason: "Expiry not posted on board.",
        },
        names,
        TODAY,
      ),
    ).toBe("Renewal declined Dec 4 by Test Admin: Expiry not posted on board.");
  });
});

describe("prepareHistoryRows and historyDiffersFromCurrent", () => {
  const doc = (key: string) => ({
    key,
    name: `${key}.pdf`,
    contentType: "application/pdf",
    size: 1024,
  });

  it("deduplicates adjacent documents and repeated credentials matching the current license", () => {
    const lic = staffLicense({
      number: "TX-2",
      practitioner: "Dr. Ana",
      document: doc("k2"),
      history: [
        // Oldest: distinct credential and distinct doc -> show both
        {
          number: "TX-1",
          practitioner: "Dr. Old",
          document: doc("k1"),
          review: { status: "requested", at: OCT_1, by: "a@clinic.test" },
        },
        // Middle: same doc as oldest, but newer (index 0) has k2 so middle shows k1?
        // Wait: newest-first order is [record2(k2), record1(k1), record0(k1)].
        {
          number: "TX-2",
          practitioner: "Dr. Ana",
          document: doc("k1"),
          review: {
            status: "declined",
            at: NOV_3,
            by: "user_ana",
            reason: "Blurry",
          },
        },
        // Newest history: same doc as current license (k2) and same credential -> hide both
        {
          number: "TX-2",
          practitioner: "Dr. Ana",
          document: doc("k2"),
          review: { status: "requested", at: DEC_4, by: "a@clinic.test" },
        },
      ],
    });

    const rows = prepareHistoryRows(lic);
    expect(rows.map((row) => row.record.review.at)).toEqual([
      DEC_4,
      NOV_3,
      OCT_1,
    ]);
    // Index 0 matches current license k2 + same credential -> both hidden.
    expect(rows[0]).toMatchObject({
      showCredential: false,
      showDocument: false,
    });
    // Index 1 has k1 (differs from index 0's k2), same credential -> show doc, hide credential.
    expect(rows[1]).toMatchObject({
      showCredential: false,
      showDocument: true,
    });
    // Index 2 has k1 (matches index 1's k1), different credential -> hide doc, show credential.
    expect(rows[2]).toMatchObject({
      showCredential: true,
      showDocument: false,
    });
    expect(historyDiffersFromCurrent(lic)).toBe(true);
  });

  it("compares index 0 against the current renewal document and current license document", () => {
    const lic = staffLicense({
      number: "TX-1",
      practitioner: "Dr. Ana",
      document: doc("k1"),
      review: {
        status: "verified",
        at: NOV_3,
        by: "user_ana",
        expiresOn: "2027-06-30",
      },
      renewal: {
        number: "TX-2",
        practitioner: "Dr. Ana",
        document: doc("k2"),
        at: DEC_4,
        by: "a@clinic.test",
        declined: null,
      },
      history: [
        {
          number: "TX-1",
          practitioner: "Dr. Ana",
          document: doc("k1"),
          review: { status: "requested", at: OCT_1, by: "a@clinic.test" },
        },
      ],
    });
    const rows = prepareHistoryRows(lic);
    expect(rows[0]).toMatchObject({
      showCredential: false,
      showDocument: false,
    });
    expect(historyDiffersFromCurrent(lic)).toBe(false);
  });

  it("treats legacy null-credential records as not differing from current", () => {
    const lic = staffLicense({
      number: "TX-1",
      practitioner: "Dr. Ana",
      history: [
        {
          number: null,
          practitioner: null,
          document: null,
          review: { status: "requested", at: OCT_1, by: "a@clinic.test" },
        },
      ],
    });
    expect(historyDiffersFromCurrent(lic)).toBe(false);
    expect(prepareHistoryRows(lic)[0]).toMatchObject({
      showCredential: false,
      showDocument: false,
    });
  });
});

describe("rxQueueCounts and nextCardCandidates", () => {
  it("counts member Rx requests and pending Rx applications separately", () => {
    expect(
      rxQueueCounts([
        { kind: "membership", applicationType: "rx" },
        { kind: "membership", applicationType: "general" },
        { kind: "membership", applicationType: "rx" },
        { kind: "rx_request" },
        { kind: "pricing" },
        { kind: "join_request" },
      ]),
    ).toEqual({ rxRequests: 1, rxApplications: 2 });
  });

  it("orders surviving card candidates: following cards first, then preceding nearest-first", () => {
    expect(nextCardCandidates(["a", "b", "c"], "a")).toEqual(["b", "c"]);
    expect(nextCardCandidates(["a", "b", "c"], "b")).toEqual(["c", "a"]);
    expect(nextCardCandidates(["a", "b", "c"], "c")).toEqual(["b", "a"]);
    expect(nextCardCandidates(["a"], "a")).toEqual([]);
  });
});
