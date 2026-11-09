import { stegaClean } from "next-sanity";

import type { MarketingLink } from "@/lib/cms/types";
import { getShopOrigin } from "@/lib/origins";

export function hrefForLink(link: MarketingLink | null | undefined): string | null {
  if (!link) return null;
  const destination = stegaClean(link.destination);

  if (destination === "contact") return "/contact";

  if (destination === "page") {
    const page = link.page;
    if (!page) return null;
    if (page._type === "homePage") return "/";
    const slug = stegaClean(page.slug)?.trim();
    if (!slug) return null;
    return `/${slug}`;
  }

  if (destination === "shop") {
    const shopPath = stegaClean(link.shopPath)?.trim();
    if (!shopPath || !shopPath.startsWith("/") || shopPath.startsWith("//")) return null;
    return `${getShopOrigin()}${shopPath}`;
  }

  if (destination === "external") {
    const href = stegaClean(link.href)?.trim();
    if (!href?.startsWith("https://")) return null;
    return href;
  }

  if (destination === "email") {
    const email = stegaClean(link.email)?.trim();
    if (!email || email.includes("/") || !email.includes("@")) return null;
    return `mailto:${email}`;
  }

  if (destination === "phone") {
    const phone = stegaClean(link.phone)?.trim();
    if (!phone) return null;
    const compact = phone.replace(/[^\d+]/g, "");
    if (!compact) return null;
    return `tel:${compact}`;
  }

  return null;
}
