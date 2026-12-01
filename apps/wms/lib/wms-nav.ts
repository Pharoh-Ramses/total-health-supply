export type NavBadgeKey =
  | "ordersAttention"
  | "purchasingOpen"
  | "lowStock"
  | "requestsTotal"
  | "intakeNew"
  | "qboIssues";

export type NavBadgeTone = "critical" | "caution" | "info";

export type NavItem = {
  href: string;
  label: string;
  exact?: boolean;
  also?: readonly string[];
  exclude?: readonly string[];
  badge?: {
    key: NavBadgeKey;
    tone: NavBadgeTone;
  };
};

export type NavGroup = {
  label: string | null;
  items: readonly NavItem[];
};

export const WMS_NAV_GROUPS: readonly NavGroup[] = [
  {
    label: null,
    items: [{ href: "/", label: "Overview", exact: true }],
  },
  {
    label: "Fulfillment",
    items: [
      {
        href: "/orders",
        label: "Orders",
        badge: { key: "ordersAttention", tone: "critical" },
      },
      {
        href: "/receiving/purchasing",
        label: "Purchasing",
        badge: { key: "purchasingOpen", tone: "caution" },
      },
      {
        href: "/receiving",
        label: "Receiving",
        exclude: ["/receiving/purchasing"],
      },
    ],
  },
  {
    label: "Catalog & Stock",
    items: [
      { href: "/products", label: "Products" },
      {
        href: "/inventory",
        label: "Inventory",
        badge: { key: "lowStock", tone: "caution" },
      },
    ],
  },
  {
    label: "Practices & Sales",
    items: [
      {
        href: "/requests",
        label: "Approvals & Pricing",
        badge: { key: "requestsTotal", tone: "info" },
      },
      { href: "/clients", label: "Clients" },
      { href: "/storefronts", label: "Storefronts" },
      { href: "/users", label: "Shop Users" },
      {
        href: "/intake",
        label: "Form Submissions",
        badge: { key: "intakeNew", tone: "info" },
      },
    ],
  },
  {
    label: "Integrations & Admin",
    items: [
      {
        href: "/quickbooks",
        label: "QuickBooks",
        also: ["/settings/quickbooks-posting"],
        badge: { key: "qboIssues", tone: "critical" },
      },
      {
        href: "/settings",
        label: "Settings",
        also: ["/channels"],
        exclude: ["/settings/quickbooks-posting"],
      },
    ],
  },
];

function under(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isNavItemActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  if ((item.exclude ?? []).some((href) => under(pathname, href))) return false;
  return (
    under(pathname, item.href) ||
    (item.also ?? []).some((href) => under(pathname, href))
  );
}

export type OverviewTotalsSnapshot = {
  totals:
    | {
        kind: "counted";
        counts: {
          order: { exception: number };
          checkout: { held: number };
          task: { open: number };
          stock: { low: number };
          qbo: { blocked: number; review: number; rejected: number };
        };
      }
    | { kind: "uninitialized" };
  requests: {
    total: number;
  };
  intake: {
    new: number;
  };
};

export type NavBadges = Record<NavBadgeKey, number>;

export function navBadgesFromTotals(
  read: OverviewTotalsSnapshot | null | undefined,
): NavBadges {
  const counts = read?.totals.kind === "counted" ? read.totals.counts : null;
  return {
    ordersAttention: counts ? counts.order.exception + counts.checkout.held : 0,
    purchasingOpen: counts ? counts.task.open : 0,
    lowStock: counts ? counts.stock.low : 0,
    requestsTotal: read ? read.requests.total : 0,
    intakeNew: read ? read.intake.new : 0,
    qboIssues: counts
      ? counts.qbo.blocked + counts.qbo.review + counts.qbo.rejected
      : 0,
  };
}
