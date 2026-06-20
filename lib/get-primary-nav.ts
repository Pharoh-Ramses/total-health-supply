import { getPracticeSolutionNav } from "@/lib/cms/get-practice-solution";
import type { NavItem } from "@/lib/nav-config";

export async function getPrimaryNav(): Promise<NavItem[]> {
  const practicePages = await getPracticeSolutionNav();

  return [
    { type: "link", label: "Shop", href: "/products" },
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
        { label: "Sign up / Log in", href: "[REDACTED]" },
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
}
