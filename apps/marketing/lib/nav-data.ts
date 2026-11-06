import { publicIndexEntries } from "@/lib/cms/index-model";
import type { PublishedIndex } from "@/lib/cms/types";
import type { NavItem } from "@/lib/nav-config";

const accountItems = [
  { label: "Sign up / Log in", href: "/sign-in" },
  { label: "Account overview", href: "/account" },
  { label: "Order history", href: "/account/orders" },
  { label: "Buy again", href: "/account/buy-again" },
  { label: "Addresses", href: "/account/addresses" },
  { label: "Profile & security", href: "/account/settings" },
];

export function navFromIndex(index: PublishedIndex): NavItem[] {
  const practices = publicIndexEntries(index).filter((entry) => entry.kind === "practice");

  return [
    { type: "link", label: "Shop", href: "/products" },
    { type: "link", label: "Categories", href: "/categories" },
    {
      type: "dropdown",
      label: "Practices",
      items: practices.map((page) => ({
        label: page.label,
        href: page.path,
      })),
    },
    {
      type: "dropdown",
      label: "Account info",
      href: "/account",
      items: accountItems,
    },
    { type: "link", label: "Contact us", href: "/contact" },
    { type: "link", label: "Cart", href: "/cart" },
  ];
}
