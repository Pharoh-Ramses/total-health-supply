import { publicIndexEntries } from "@/lib/cms/index-model";
import type { PublishedIndex } from "@/lib/cms/types";
import { primaryNav, type NavItem } from "@/lib/nav-config";

export function navFromIndex(index: PublishedIndex): NavItem[] {
  const practices = publicIndexEntries(index).filter((entry) => entry.kind === "practice");
  const items = [...primaryNav];
  if (practices.length > 0) {
    items.splice(2, 0, {
      type: "dropdown",
      label: "Care settings",
      items: practices.map((page) => ({
        label: page.label,
        href: page.path,
      })),
    });
  }
  return items;
}
