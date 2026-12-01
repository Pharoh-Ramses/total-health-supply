import { describe, expect, it } from "vitest";

import {
  WMS_NAV_GROUPS,
  isNavItemActive,
  navBadgesFromTotals,
  type OverviewTotalsSnapshot,
} from "./wms-nav";

const ALL_ITEMS = WMS_NAV_GROUPS.flatMap((group) => group.items);

function activeLabels(pathname: string): string[] {
  return ALL_ITEMS.filter((item) => isNavItemActive(pathname, item)).map(
    (item) => item.label,
  );
}

describe("WMS_NAV_GROUPS", () => {
  it("organizes Overview and the four operational groups in order", () => {
    expect(WMS_NAV_GROUPS.map((group) => group.label)).toEqual([
      null,
      "Fulfillment",
      "Catalog & Stock",
      "Practices & Sales",
      "Integrations & Admin",
    ]);
    expect(
      WMS_NAV_GROUPS.map((group) => group.items.map((item) => item.label)),
    ).toEqual([
      ["Overview"],
      ["Orders", "Purchasing", "Receiving"],
      ["Products", "Inventory"],
      [
        "Approvals & Pricing",
        "Clients",
        "Storefronts",
        "Shop Users",
        "Form Submissions",
      ],
      ["QuickBooks", "Settings"],
    ]);
  });
});

describe("isNavItemActive", () => {
  it("matches every portal route to exactly one navigation item", () => {
    const cases: Array<[string, string]> = [
      ["/", "Overview"],
      ["/orders", "Orders"],
      ["/orders/new", "Orders"],
      ["/orders/ord_123", "Orders"],
      ["/orders/woocommerce", "Orders"],
      ["/receiving/purchasing", "Purchasing"],
      ["/receiving/purchasing/task_1", "Purchasing"],
      ["/receiving", "Receiving"],
      ["/receiving/rcpt_42", "Receiving"],
      ["/products", "Products"],
      ["/products/import", "Products"],
      ["/products/sku_1", "Products"],
      ["/inventory", "Inventory"],
      ["/inventory/sku_1", "Inventory"],
      ["/requests", "Approvals & Pricing"],
      ["/clients", "Clients"],
      ["/clients/cl_9", "Clients"],
      ["/storefronts", "Storefronts"],
      ["/storefronts/sf_1", "Storefronts"],
      ["/users", "Shop Users"],
      ["/users/usr_7", "Shop Users"],
      ["/intake", "Form Submissions"],
      ["/intake/rcpt_9", "Form Submissions"],
      ["/quickbooks", "QuickBooks"],
      ["/quickbooks/inventory", "QuickBooks"],
      ["/settings/quickbooks-posting", "QuickBooks"],
      ["/settings/quickbooks-posting/job_1", "QuickBooks"],
      ["/settings", "Settings"],
      ["/settings/staff", "Settings"],
      ["/settings/salespeople", "Settings"],
      ["/settings/forms", "Settings"],
      ["/channels", "Settings"],
    ];

    for (const [pathname, expected] of cases) {
      expect(activeLabels(pathname), pathname).toEqual([expected]);
    }
  });

  it("does not match partial path prefixes without a slash boundary", () => {
    expect(activeLabels("/receiving-extra")).toEqual([]);
    expect(activeLabels("/settings-extra")).toEqual([]);
    expect(activeLabels("/orders-archive")).toEqual([]);
    expect(activeLabels("/storefronts-extra")).toEqual([]);
  });
});

describe("navBadgesFromTotals", () => {
  it("returns zeros while overview totals are loading or missing", () => {
    const zeros = {
      ordersAttention: 0,
      purchasingOpen: 0,
      lowStock: 0,
      requestsTotal: 0,
      intakeNew: 0,
      qboIssues: 0,
    };
    expect(navBadgesFromTotals(undefined)).toEqual(zeros);
    expect(navBadgesFromTotals(null)).toEqual(zeros);
  });

  it("derives each sidebar badge count from counted totals, requests, and intake", () => {
    const snapshot: OverviewTotalsSnapshot = {
      totals: {
        kind: "counted",
        counts: {
          order: { exception: 3 },
          checkout: { held: 2 },
          task: { open: 7 },
          stock: { low: 4 },
          qbo: { blocked: 1, review: 2, rejected: 5 },
        },
      },
      requests: { total: 6 },
      intake: { new: 9 },
    };

    expect(navBadgesFromTotals(snapshot)).toEqual({
      ordersAttention: 5,
      purchasingOpen: 7,
      lowStock: 4,
      requestsTotal: 6,
      intakeNew: 9,
      qboIssues: 8,
    });
  });

  it("keeps live requestsTotal and intakeNew when transactional totals are uninitialized", () => {
    const snapshot: OverviewTotalsSnapshot = {
      totals: { kind: "uninitialized" },
      requests: { total: 3 },
      intake: { new: 4 },
    };

    expect(navBadgesFromTotals(snapshot)).toEqual({
      ordersAttention: 0,
      purchasingOpen: 0,
      lowStock: 0,
      requestsTotal: 3,
      intakeNew: 4,
      qboIssues: 0,
    });
  });
});
