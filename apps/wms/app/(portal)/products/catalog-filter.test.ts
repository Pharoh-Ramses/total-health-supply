import { describe, expect, it } from "vitest";

import { catalogHref, parseCatalogFilter } from "./catalog-filter";

describe("parseCatalogFilter", () => {
  it("maps legacy website=published bookmarks to listed", () => {
    const parsed = parseCatalogFilter({ website: "published" });
    expect(parsed.website).toBe("listed");
    expect(catalogHref(parsed)).toBe("/products?website=listed");
  });

  it("handles array website params, current values, and unknown values", () => {
    expect(
      parseCatalogFilter({ website: ["published", "hidden"] }).website,
    ).toBe("listed");
    expect(parseCatalogFilter({ website: "listed" }).website).toBe("listed");
    expect(parseCatalogFilter({ website: "hidden" }).website).toBe("hidden");
    expect(parseCatalogFilter({ website: "unknown" }).website).toBeNull();
  });

  it("defaults to grouped products mode and persists mode=skus in the URL", () => {
    const defaultFilter = parseCatalogFilter({});
    expect(defaultFilter.mode).toBe("products");
    expect(catalogHref(defaultFilter)).toBe("/products");

    const skusFilter = parseCatalogFilter({ mode: "skus" });
    expect(skusFilter.mode).toBe("skus");
    expect(catalogHref(skusFilter)).toBe("/products?mode=skus");

    expect(parseCatalogFilter({ mode: "invalid" }).mode).toBe("products");
  });
});
