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
  const items: NavItem[] = [
    { type: "link", label: "Shop supplies", href: "/products" },
    { type: "link", label: "Request pricing", href: "/request-a-quote" },
  ];
  if (practices.length > 0) {
    items.push({
      type: "dropdown",
      label: "Care settings",
      items: practices.map((page) => ({
        label: page.label,
        href: page.path,
      })),
    });
  }
  items.push(
    { type: "link", label: "How ordering works", href: "/how-ordering-works" },
    {
      type: "dropdown",
      label: "Account",
      href: "/account",
      items: accountItems,
    },
    { type: "link", label: "Contact", href: "/contact" },
    { type: "link", label: "Cart", href: "/cart" },
  );
  return items;
}
