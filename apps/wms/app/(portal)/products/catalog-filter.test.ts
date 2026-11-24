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
});
