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

export const PRACTICE_SIGNUP = "/sign-up?redirect_url=/welcome";

export const primaryNav: NavItem[] = [
  { type: "link", label: "Shop supplies", href: "/products" },
  { type: "link", label: "Become a member", href: PRACTICE_SIGNUP },
  { type: "link", label: "How ordering works", href: "/how-ordering-works" },
  {
    type: "dropdown",
    label: "Account",
    href: "/account",
    items: [
      { label: "Sign in", href: "/sign-in" },
      { label: "Account overview", href: "/account" },
      { label: "Orders and reorders", href: "/account/orders" },
      { label: "Addresses", href: "/account/addresses" },
      { label: "Profile & security", href: "/account/settings" },
    ],
  },
  { type: "link", label: "Contact", href: "/contact" },
  { type: "link", label: "Cart", href: "/cart" },
];

export const LOGO_ALT = "Total Health Supply";
