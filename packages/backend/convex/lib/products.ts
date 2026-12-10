import { packagingFromDescription } from "../../catalog-packaging";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { brandSlug, productGroupSpec, slugify } from "./productGrouping";
import { sameValue } from "./sameValue";

const MAX_GROUP_VARIANTS = 1024;
const MAX_PRODUCT_CATEGORIES = 16;
const MAX_SEARCH_TEXT = 500;
const STRICTEST_CLASS_FIRST = ["restricted", "provider_only", "otc"] as const;

async function uniqueProductSlug(
  ctx: MutationCtx,
  base: string,
): Promise<string> {
  const root = slugify(base) || "product";
  for (let suffix = 1; suffix < 1000; suffix += 1) {
    const candidate = suffix === 1 ? root : `${root.slice(0, 74)}-${suffix}`;
    const taken = await ctx.db
      .query("products")
      .withIndex("by_slug", (q) => q.eq("slug", candidate))
      .first();
    if (!taken) return candidate;
  }
  throw new Error(`Could not find a free product slug for ${root}.`);
}

export async function ensureProductForSku(
  ctx: MutationCtx,
  sku: Doc<"skus">,
): Promise<Doc<"products">> {
  if (sku.productId) {
    const existing = await ctx.db.get(sku.productId);
    if (existing) {
      if (!sku.variantLabel?.trim()) {
        const spec = productGroupSpec(sku);
        await ctx.db.patch(sku._id, { variantLabel: spec.variantLabel });
      }
      return existing;
    }
  }

  const spec = productGroupSpec(sku);
  let product = await ctx.db
    .query("products")
    .withIndex("by_group_key", (q) => q.eq("groupKey", spec.groupKey))
    .first();

  if (!product) {
    const slug = await uniqueProductSlug(
      ctx,
      spec.baseTitle || sku.slug || sku.sku,
    );
    const productId = await ctx.db.insert("products", {
      groupKey: spec.groupKey,
      slug,
      title: spec.baseTitle.slice(0, 200),
      brand: sku.brand,
      brandSlug: brandSlug(sku.brand),
      description: sku.description,
      imageUrl: sku.photo?.url ?? sku.imageUrl,
      distributionClass: sku.distributionClass,
      status: sku.status,
      wooParentId: sku.wooParentId,
      variantCount: 1,
      updatedAt: sku.updatedAt,
    });
    const inserted = await ctx.db.get(productId);
    if (!inserted) throw new Error("Failed to read inserted product.");
    product = inserted;
  }

  const skuPatch: Partial<Doc<"skus">> = {};
  if (sku.productId !== product._id) skuPatch.productId = product._id;
  if (sku.variantLabel !== spec.variantLabel) {
    skuPatch.variantLabel = spec.variantLabel;
  }
  if (Object.keys(skuPatch).length > 0) {
    await ctx.db.patch(sku._id, skuPatch);
  }

  return product;
}

async function reconcileProductCategories(
  ctx: MutationCtx,
  productId: Id<"products">,
  nonArchived: Doc<"skus">[],
) {
  const wanted = new Set<Id<"categories">>();
  for (const child of nonArchived) {
    const memberships = await ctx.db
      .query("skuCategories")
      .withIndex("by_sku", (q) => q.eq("skuId", child._id))
      .take(MAX_PRODUCT_CATEGORIES);
    for (const membership of memberships) {
      wanted.add(membership.categoryId);
    }
  }

  const existing = await ctx.db
    .query("productCategories")
    .withIndex("by_product", (q) => q.eq("productId", productId))
    .take(64);

  for (const link of existing) {
    if (wanted.has(link.categoryId)) {
      wanted.delete(link.categoryId);
      continue;
    }
    await ctx.db.delete(link._id);
    const category = await ctx.db.get(link.categoryId);
    if (category) {
      await ctx.db.patch(category._id, {
        groupedProductCount: Math.max(
          0,
          (category.groupedProductCount ?? 0) - 1,
        ),
      });
    }
  }

  for (const categoryId of wanted) {
    const category = await ctx.db.get(categoryId);
    if (!category) continue;
    const currentCount = category.groupedProductCount ?? 0;
    await ctx.db.insert("productCategories", {
      productId,
      categoryId,
      listIndex: currentCount,
    });
    await ctx.db.patch(category._id, {
      groupedProductCount: currentCount + 1,
    });
  }
}

export async function syncProduct(
  ctx: MutationCtx,
  productId: Id<"products">,
): Promise<Doc<"products"> | null> {
  const product = await ctx.db.get(productId);
  if (!product) return null;

  const children = (
    await ctx.db
      .query("skus")
      .withIndex("by_product", (q) => q.eq("productId", productId))
      .take(MAX_GROUP_VARIANTS)
  ).sort((a, b) => a.sku.localeCompare(b.sku));

  const nonArchived = children.filter((child) => child.status !== "archived");
  const active = children.filter((child) => child.status === "active");

  if (children.length === 0) {
    const emptyPatch = {
      status: "archived" as const,
      variantCount: 0,
    };
    if (product.status !== emptyPatch.status || product.variantCount !== 0) {
      await ctx.db.patch(productId, emptyPatch);
    }
    await reconcileProductCategories(ctx, productId, []);
    return await ctx.db.get(productId);
  }

  const status: Doc<"products">["status"] =
    active.length > 0
      ? "active"
      : nonArchived.length > 0
        ? "draft"
        : "archived";
  const variantCount =
    nonArchived.length > 0 ? nonArchived.length : children.length;

  const pool =
    active.length > 0 ? active : nonArchived.length > 0 ? nonArchived : children;

  const distributionClass: Doc<"products">["distributionClass"] =
    STRICTEST_CLASS_FIRST.find((candidate) =>
      active.some((child) => child.distributionClass === candidate),
    ) ?? pool[0]!.distributionClass;

  const imageUrl =
    pool.find((child) => child.photo?.url)?.photo?.url ??
    pool.find((child) => child.imageUrl)?.imageUrl;
  const brand = pool.find((child) => child.brand?.trim())?.brand;
  const nextBrandSlug = brandSlug(brand);
  const description = pool.find((child) => child.description?.trim())?.description;
  const wooParentId =
    children.find((child) => child.wooParentId !== undefined)?.wooParentId ??
    product.wooParentId;

  let title = product.title;
  if (children.length === 1) {
    const singleBase = productGroupSpec(children[0]!).baseTitle.slice(0, 200);
    if (singleBase) title = singleBase;
  } else if (wooParentId !== undefined) {
    const baseTitles = new Set(
      pool.map((child) => productGroupSpec(child).baseTitle.slice(0, 200)),
    );
    if (baseTitles.size === 1) {
      const only = [...baseTitles][0];
      if (only) title = only;
    }
  }

  const fields = {
    title,
    brand,
    brandSlug: nextBrandSlug,
    description,
    imageUrl,
    distributionClass,
    status,
    wooParentId,
    variantCount,
  };

  const changed = Object.entries(fields).some(
    ([key, value]) => !sameValue(product[key as keyof typeof fields], value),
  );
  if (changed) {
    await ctx.db.patch(productId, fields);
  }

  await reconcileProductCategories(ctx, productId, nonArchived);
  return changed ? await ctx.db.get(productId) : product;
}

async function bumpStorefrontProductCounts(
  ctx: MutationCtx,
  storefrontId: Id<"storefronts">,
  delta: { active: number; inStock: number },
) {
  const storefront = await ctx.db.get(storefrontId);
  if (!storefront) return;
  await ctx.db.patch(storefrontId, {
    activeProductCount: Math.max(
      0,
      (storefront.activeProductCount ?? 0) + delta.active,
    ),
    inStockProductCount: Math.max(
      0,
      (storefront.inStockProductCount ?? 0) + delta.inStock,
    ),
  });
}

async function bumpBrandGroupedCount(
  ctx: MutationCtx,
  slug: string,
  title: string | undefined,
  delta: number,
) {
  if (!slug || delta === 0) return;
  const existing = await ctx.db
    .query("brands")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
  if (!existing) {
    if (delta > 0 && title?.trim()) {
      await ctx.db.insert("brands", {
        slug,
        title: title.trim(),
        productCount: 0,
        groupedProductCount: delta,
      });
    }
    return;
  }
  await ctx.db.patch(existing._id, {
    groupedProductCount: Math.max(
      0,
      (existing.groupedProductCount ?? 0) + delta,
    ),
  });
}

async function bumpStorefrontFacet(
  ctx: MutationCtx,
  storefrontId: Id<"storefronts">,
  kind: "brand" | "category",
  slug: string,
  title: string | undefined,
  delta: number,
) {
  if (!slug || delta === 0) return;
  const existing = await ctx.db
    .query("storefrontFacets")
    .withIndex("by_storefront_kind_slug", (q) =>
      q.eq("storefrontId", storefrontId).eq("kind", kind).eq("slug", slug),
    )
    .unique();
  if (!existing) {
    if (delta > 0) {
      await ctx.db.insert("storefrontFacets", {
        storefrontId,
        kind,
        slug,
        title: title?.trim() || slug,
        productCount: delta,
      });
    }
    return;
  }
  const nextCount = Math.max(0, existing.productCount + delta);
  const nextTitle = title?.trim() || existing.title;
  if (nextCount !== existing.productCount || nextTitle !== existing.title) {
    await ctx.db.patch(existing._id, {
      productCount: nextCount,
      title: nextTitle,
    });
  }
}

type CountedProduct = Pick<
  Doc<"storefrontProducts">,
  "active" | "inStock" | "brand" | "brandSlug" | "categories"
>;

async function recountStorefrontProduct(
  ctx: MutationCtx,
  storefront: Doc<"storefronts">,
  before: CountedProduct | null,
  after: CountedProduct,
) {
  const wasActive = before?.active ?? false;
  const delta = {
    active: Number(after.active) - Number(wasActive),
    inStock:
      Number(after.active && after.inStock) -
      Number(wasActive && (before?.inStock ?? false)),
  };
  if (delta.active !== 0 || delta.inStock !== 0) {
    await bumpStorefrontProductCounts(ctx, storefront._id, delta);
  }

  const sameBrand = before?.brandSlug === after.brandSlug;
  if (before?.active && !(after.active && sameBrand)) {
    await bumpStorefrontFacet(
      ctx,
      storefront._id,
      "brand",
      before.brandSlug,
      before.brand,
      -1,
    );
  }
  if (after.active && !(wasActive && sameBrand)) {
    await bumpStorefrontFacet(
      ctx,
      storefront._id,
      "brand",
      after.brandSlug,
      after.brand,
      1,
    );
  }

  const beforeCategories = new Map(
    (before?.active ? before.categories : []).map((c) => [c.slug, c.title]),
  );
  const afterCategories = new Map(
    (after.active ? after.categories : []).map((c) => [c.slug, c.title]),
  );
  for (const [slug, title] of beforeCategories) {
    if (!afterCategories.has(slug)) {
      await bumpStorefrontFacet(
        ctx,
        storefront._id,
        "category",
        slug,
        title,
        -1,
      );
    }
  }
  for (const [slug, title] of afterCategories) {
    if (!beforeCategories.has(slug)) {
      await bumpStorefrontFacet(
        ctx,
        storefront._id,
        "category",
        slug,
        title,
        1,
      );
    }
  }

  if (storefront.slug !== "ths") return;
  if (before?.active && !(after.active && sameBrand)) {
    await bumpBrandGroupedCount(ctx, before.brandSlug, before.brand, -1);
  }
  if (after.active && !(wasActive && sameBrand)) {
    await bumpBrandGroupedCount(ctx, after.brandSlug, after.brand, 1);
  }
}

function collectCategories(
  listings: Doc<"storefrontListings">[],
): Array<{ slug: string; title: string }> {
  const bySlug = new Map<string, { slug: string; title: string }>();
  for (const listing of listings) {
    for (const category of listing.categories) {
      if (!bySlug.has(category.slug)) {
        bySlug.set(category.slug, { slug: category.slug, title: category.title });
      }
    }
  }
  return [...bySlug.values()]
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .slice(0, MAX_PRODUCT_CATEGORIES);
}

function buildProductSearchText(
  product: Doc<"products">,
  categories: Array<{ slug: string; title: string }>,
  listings: Doc<"storefrontListings">[],
): string {
  const parts: string[] = [
    product.title,
    product.slug,
    product.brand ?? "",
    ...categories.map((category) => `${category.title} ${category.slug}`),
  ];
  for (const listing of listings) {
    parts.push(listing.sku);
    if (listing.variantLabel) parts.push(listing.variantLabel);
  }
  return parts.filter(Boolean).join(" ").toLowerCase().slice(0, MAX_SEARCH_TEXT);
}

export async function syncStorefrontProduct(
  ctx: MutationCtx,
  storefront: Doc<"storefronts">,
  productId: Id<"products">,
): Promise<Id<"storefrontProducts"> | null> {
  const product = await ctx.db.get(productId);
  if (!product) return null;

  const [listings, existing] = await Promise.all([
    ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_product", (q) =>
        q.eq("storefrontId", storefront._id).eq("productId", productId),
      )
      .take(MAX_GROUP_VARIANTS),
    ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_product", (q) =>
        q.eq("storefrontId", storefront._id).eq("productId", productId),
      )
      .unique(),
  ]);

  if (listings.length === 0) {
    if (!existing) return null;
    const deactivated = {
      slug: product.slug,
      title: product.title,
      brand: product.brand,
      brandSlug: product.brandSlug,
      imageUrl: product.imageUrl,
      distributionClass: product.distributionClass,
      searchText: buildProductSearchText(product, [], []),
      categories: [],
      active: false,
      inStock: false,
      variantCount: 0,
      minRetailPrice: 0,
      maxRetailPrice: 0,
      defaultSkuId: existing.defaultSkuId,
      defaultSku: existing.defaultSku,
      defaultPackaging: existing.defaultPackaging,
    };
    await recountStorefrontProduct(ctx, storefront, existing, deactivated);
    const changed = Object.entries(deactivated).some(
      ([key, value]) =>
        !sameValue(existing[key as keyof typeof deactivated], value),
    );
    if (changed) await ctx.db.patch(existing._id, deactivated);
    return existing._id;
  }

  const activeVariants = listings.filter((listing) => listing.active);
  const active = activeVariants.length > 0;
  const pool = [...(active ? activeVariants : listings)].sort((a, b) => {
    if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
    if (a.retailPrice !== b.retailPrice) return a.retailPrice - b.retailPrice;
    return a.sku.localeCompare(b.sku);
  });

  const defaultListing = pool[0]!;
  const defaultSkuDoc = await ctx.db.get(defaultListing.skuId);
  const defaultPackaging =
    packagingFromDescription(defaultSkuDoc?.description ?? null) ?? undefined;

  const prices = pool.map((listing) => listing.retailPrice);
  const minRetailPrice = Math.min(...prices);
  const maxRetailPrice = Math.max(...prices);
  const categories = collectCategories(pool);
  const imageUrl =
    product.imageUrl ?? pool.find((listing) => listing.imageUrl)?.imageUrl;

  const fields = {
    slug: product.slug,
    title: product.title,
    brand: product.brand,
    brandSlug: product.brandSlug,
    imageUrl,
    distributionClass: product.distributionClass,
    searchText: buildProductSearchText(product, categories, pool),
    categories,
    active,
    inStock: activeVariants.some((listing) => listing.inStock),
    variantCount: activeVariants.length,
    minRetailPrice,
    maxRetailPrice,
    defaultSkuId: defaultListing.skuId,
    defaultSku: defaultListing.sku,
    defaultPackaging,
  };

  await recountStorefrontProduct(ctx, storefront, existing, fields);

  if (existing) {
    const changed = Object.entries(fields).some(
      ([key, value]) => !sameValue(existing[key as keyof typeof fields], value),
    );
    if (changed) await ctx.db.patch(existing._id, fields);
    return existing._id;
  }

  const listIndex =
    (await ctx.db.get(storefront._id))?.nextProductListIndex ?? 0;
  await ctx.db.patch(storefront._id, { nextProductListIndex: listIndex + 1 });
  return await ctx.db.insert("storefrontProducts", {
    storefrontId: storefront._id,
    productId,
    listIndex,
    ...fields,
  });
}
