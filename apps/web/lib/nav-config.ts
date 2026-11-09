import { marketingPracticePages } from "@ths/site-routing";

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

export const primaryNav: NavItem[] = [
  { type: "link", label: "Shop supplies", href: "/products" },
  { type: "link", label: "Categories", href: "/categories" },
  {
    type: "dropdown",
    label: "Care settings",
    items: marketingPracticePages.map(({ title, slug }) => ({
      label: title,
      href: `/${slug}`,
    })),
  },
  {
    type: "dropdown",
    label: "Account",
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
  { type: "link", label: "Contact", href: "/contact" },
  { type: "link", label: "Cart", href: "/cart" },
];

export const LOGO_ALT = "Total Health Supply";
