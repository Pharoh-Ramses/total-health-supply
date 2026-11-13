export const accountNavigation = [
  { href: "/account", label: "Overview", exact: true },
  { href: "/account/orders", label: "Orders", exact: false },
  { href: "/account/products", label: "Products & pricing", exact: false },
  { href: "/account/practice", label: "Practice", exact: false },
  { href: "/account/team", label: "Team", exact: false },
  { href: "/account/addresses", label: "Addresses", exact: false },
  { href: "/account/payments", label: "Payment methods", exact: false },
  { href: "/account/settings", label: "Profile & security", exact: false },
] satisfies Array<{ href: string; label: string; exact: boolean }>;
