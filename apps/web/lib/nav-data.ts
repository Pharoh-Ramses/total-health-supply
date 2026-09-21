import { getPracticeSolutionNav } from "@/lib/content/get-practice-solution";
import type { NavItem } from "@/lib/nav-config";

export async function getPrimaryNav(): Promise<NavItem[]> {
  const practicePages = await getPracticeSolutionNav();

  return [
    { type: "link", label: "Shop", href: "/products" },
    { type: "link", label: "Categories", href: "/categories" },
    {
      type: "dropdown",
      label: "Practices",
      items: practicePages.map((page) => ({
        label: page.title,
        href: `/${page.slug}`,
      })),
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
}
