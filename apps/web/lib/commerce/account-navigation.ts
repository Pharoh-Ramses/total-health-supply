export const accountNavigation = [
  {
    href: "/account",
    label: "Overview",
    exact: true,
    group: "Purchasing",
    icon: "overview",
  },
  {
    href: "/account/products",
    label: "Products & pricing",
    exact: false,
    group: "Purchasing",
    icon: "products",
  },
  {
    href: "/account/orders",
    label: "Orders",
    exact: false,
    group: "Purchasing",
    icon: "orders",
  },
  {
    href: "/account/auto-reorders",
    label: "Auto-reorders",
    exact: false,
    group: "Purchasing",
    icon: "repeat",
  },
  {
    href: "/account/practice",
    label: "Practice details",
    exact: false,
    group: "Company",
    icon: "practice",
  },
  {
    href: "/account/team",
    label: "Team",
    exact: false,
    group: "Company",
    icon: "team",
  },
  {
    href: "/account/addresses",
    label: "My addresses",
    exact: false,
    group: "Personal settings",
    icon: "address",
  },
  {
    href: "/account/payments",
    label: "My payment methods",
    exact: false,
    group: "Personal settings",
    icon: "card",
  },
  {
    href: "/account/settings",
    label: "Profile & security",
    exact: false,
    group: "Personal settings",
    icon: "profile",
  },
] satisfies Array<{
  href: string;
  label: string;
  exact: boolean;
  group: "Purchasing" | "Company" | "Personal settings";
  icon:
    | "overview"
    | "products"
    | "orders"
    | "repeat"
    | "practice"
    | "team"
    | "address"
    | "card"
    | "profile";
}>;
