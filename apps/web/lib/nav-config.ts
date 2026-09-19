import {
  defaultPracticeSolutionSlugs,
  getDefaultPracticeSolution,
} from "@/lib/content/practice-solution-defaults";

export type NavLink = {
  label: string;
  href: string;
  external?: boolean;
};

export type NavItem =
  | ({ type: "link" } & NavLink)
  | {
      type: "dropdown";
      label: string;
      href?: string;
      items: NavLink[];
    };

function buildPracticeNavItems(): NavLink[] {
  return defaultPracticeSolutionSlugs.map((slug) => {
    const page = getDefaultPracticeSolution(slug)!;
    return {
      label: page.title,
      href: `/${slug}`,
    };
  });
}

/** Static fallback for client components that cannot await nav data. */
export const primaryNav: NavItem[] = [
  { type: "link", label: "Shop", href: "/products" },
  { type: "link", label: "Categories", href: "/categories" },
  {
    type: "dropdown",
    label: "Practices",
    items: buildPracticeNavItems(),
  },
  {
    type: "dropdown",
    label: "Account info",
    href: "/account",
    items: [
      { label: "Sign up / Log in", href: "/sign-in" },
      { label: "Account overview", href: "/account" },
      { label: "Order history", href: "/account/orders" },
      { label: "Buy again", href: "/account/buy-again" },
      { label: "Addresses", href: "/account/addresses" },
      { label: "Profile & security", href: "/account/settings" },
    ],
  },
  { type: "link", label: "Contact us", href: "/contact" },
  { type: "link", label: "Cart", href: "/cart" },
];

export const LOGO_ALT = "Total Health Supply";
