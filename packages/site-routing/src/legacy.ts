import aliases from "./legacy-products.json";
import { legacyProductSlug } from "./legacy-product-slug";

const accountPages = new Map([
  ["orders", "/account/orders"],
  ["view-order", "/account/orders"],
  ["edit-account", "/account/settings"],
  ["edit-address", "/account/addresses"],
  ["payment-methods", "/account/payments"],
  ["lost-password", "/sign-in"],
  ["reset-password", "/sign-in"],
  ["subscriptions", "/account/auto-reorders"],
]);

export function legacyProductAlias(slug: string): string | null {
  return Object.hasOwn(aliases, slug)
    ? aliases[slug as keyof typeof aliases]
    : null;
}

export function legacyShopPath(url: URL): string | null {
  const [root, page, number] = url.pathname.split("/").filter(Boolean);
  const search = url.searchParams.get("s")?.trim();
  if ((!root || root === "shop") && search) {
    return "/search?" + new URLSearchParams({ q: search });
  }
  if (root === "my-account") {
    if (page === "view-order" && /^\d+$/.test(number ?? "")) {
      return "/account/orders?q=" + number;
    }
    return accountPages.get(page) ?? "/account";
  }
  if (root === "account" && page === "buy-again") return "/account/orders";
  if (
    root === "checkout" &&
    (page === "order-received" || page === "order-pay")
  ) {
    return "/account/orders";
  }
  const last =
    url.pathname.split("/").filter(Boolean).at(-1)?.toLowerCase() ?? "";
  if (root === "product-category") {
    return page ? "/categories/" + encodeURIComponent(last) : "/categories";
  }
  if (root !== "shop" && root !== "product") return null;
  if (!page) return "/products";
  const alias = legacyProductAlias(last);
  if (alias) return alias;
  const slug = legacyProductSlug(last);
  return slug ? "/products/" + slug : "/products";
}
