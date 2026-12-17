import { PRACTICE_SIGNUP } from "@/lib/nav-config";
import { stegaClean } from "next-sanity";
import { INTAKE_FORM_META } from "@ths/backend/intake";

import type { MarketingLink } from "@/lib/cms/types";
import { getShopOrigin } from "@/lib/origins";

const STATIC_DESTINATIONS: Record<
  Extract<
    MarketingLink["destination"],
    "contact" | "quote" | "individual" | "creditApplication"
  >,
  string
> = {
  contact: INTAKE_FORM_META.contact.route,
  quote: INTAKE_FORM_META.quote.route,
  individual: INTAKE_FORM_META.individual.route,
  creditApplication: INTAKE_FORM_META.credit_application.route,
};

export function hrefForLink(link: MarketingLink | null | undefined): string | null {
  if (!link) return null;
  const destination = stegaClean(link.destination);

  switch (destination) {
    case "contact":
    case "quote":
    case "individual":
    case "creditApplication":
      return STATIC_DESTINATIONS[destination];

    case "page": {
      const page = link.page;
      if (!page) return null;
      if (page._type === "homePage") return "/";
      const slug = stegaClean(page.slug)?.trim();
      if (!slug) return null;
      return `/${slug}`;
    }

    case "shop": {
      const shopPath = stegaClean(link.shopPath)?.trim();
      if (!shopPath || !shopPath.startsWith("/") || shopPath.startsWith("//")) return null;
      return `${getShopOrigin()}${shopPath === "/sign-up" ? PRACTICE_SIGNUP : shopPath}`;
    }

    case "external": {
      const href = stegaClean(link.href)?.trim();
      if (!href?.startsWith("https://")) return null;
      return href;
    }

    case "email": {
      const email = stegaClean(link.email)?.trim();
      if (!email || email.includes("/") || !email.includes("@")) return null;
      return `mailto:${email}`;
    }

    case "phone": {
      const phone = stegaClean(link.phone)?.trim();
      if (!phone) return null;
      const compact = phone.replace(/[^\d+]/g, "");
      if (!compact) return null;
      return `tel:${compact}`;
    }

    default: {
      const unreachable: never = destination;
      void unreachable;
      return null;
    }
  }
}
