import {
  defaultPracticeSolutionSlugs,
  getDefaultPracticeSolution,
} from "@/lib/payload/practice-solution-defaults";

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
      { label: "Public order guides", href: "/account" },
      { label: "My order guide", href: "/account" },
      { label: "Create order guide", href: "/account" },
      { label: "Manage order guides", href: "/account" },
      { label: "Credit program terms", href: "/account" },
    ],
  },
  { type: "link", label: "Contact us", href: "/account" },
  { type: "link", label: "Cart", href: "/cart" },
];

export const LOGO_ALT = "Total Health Supply";
