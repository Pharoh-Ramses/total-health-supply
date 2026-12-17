import { accountNavigation } from "@/lib/commerce/account-navigation";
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

export type AccountEntryState = "loading" | "signed_in" | "signed_out";

export function accountEntry(
  state: AccountEntryState,
): Extract<NavItem, { type: "link" }> | null {
  if (state === "loading") return null;
  return state === "signed_in"
    ? { type: "link", label: "Dashboard", href: accountNavigation[0].href }
    : { type: "link", label: "Sign in", href: "/sign-in" };
}

export const becomeMemberEntry: Extract<NavItem, { type: "link" }> = {
  type: "link",
  label: "Become a member",
  href: "/sign-up?redirect_url=/welcome",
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
  { type: "link", label: "Contact", href: "/contact" },
];

export const desktopShopNav: NavItem[] = [productsLink, departmentsLink];

export const LOGO_ALT = "Total Health Supply";
