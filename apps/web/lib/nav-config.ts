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

const productsLink: NavItem = {
  type: "link",
  label: "Products",
  href: "/products",
};

const departmentsLink: NavItem = {
  type: "link",
  label: "Departments",
  href: "/categories",
};

const accountMenu: NavItem = {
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
};

export const primaryNav: NavItem[] = [
  productsLink,
  departmentsLink,
  {
    type: "dropdown",
    label: "Care settings",
    items: marketingPracticePages.map(({ title, slug }) => ({
      label: title,
      href: `/${slug}`,
    })),
  },
  accountMenu,
  { type: "link", label: "Contact", href: "/contact" },
];

export const desktopShopNav: NavItem[] = [productsLink, departmentsLink];
export const desktopAccountNav: NavItem[] = [accountMenu];

export const LOGO_ALT = "Total Health Supply";
