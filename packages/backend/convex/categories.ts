import { v } from "convex/values";

import { publicQuery } from "./lib/access";
import { getStorefrontBySlug, hasGroupedProducts } from "./lib/catalog";

const categoryItemValidator = v.object({
  slug: v.string(),
  title: v.string(),
  productCount: v.number(),
});

export const getBySlug = publicQuery({
  args: { slug: v.string() },
  returns: v.union(
    v.object({
      slug: v.string(),
      title: v.string(),
      productCount: v.number(),
      description: v.union(v.string(), v.null()),
      children: v.array(categoryItemValidator),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const category = await ctx.db
      .query("categories")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug.trim()))
      .unique();
    if (!category) return null;

    const [children, ths] = await Promise.all([
      ctx.db
        .query("categories")
        .withIndex("by_parent_id", (q) => q.eq("parentId", category._id))
        .take(64),
      getStorefrontBySlug(ctx, "ths"),
    ]);

    const useGrouped =
      category.groupedProductCount !== undefined ||
      children.some((child) => child.groupedProductCount !== undefined) ||
      Boolean(ths && hasGroupedProducts(ths));
    const countOf = (item: {
      productCount: number;
      groupedProductCount?: number;
    }) => (useGrouped ? (item.groupedProductCount ?? 0) : item.productCount);

    return {
      slug: category.slug,
      title: category.title,
      productCount: countOf(category),
      description: category.description ?? null,
      children: children
        .map((child) => ({
          slug: child.slug,
          title: child.title,
          productCount: countOf(child),
        }))
        .sort((a, b) => a.title.localeCompare(b.title)),
    };
  },
});

export const listRoots = publicQuery({
  args: {},
  returns: v.array(categoryItemValidator),
  handler: async (ctx) => {
    const roots = await ctx.db
      .query("categories")
      .withIndex("by_is_root", (q) => q.eq("isRoot", true))
      .take(128);
    const useGrouped = roots.some(
      (category) => category.groupedProductCount !== undefined,
    );
    return roots
      .map((category) => ({
        slug: category.slug,
        title: category.title,
        productCount: useGrouped
          ? (category.groupedProductCount ?? 0)
          : category.productCount,
      }))
      .filter((category) => category.productCount > 0)
      .sort((a, b) => a.title.localeCompare(b.title));
  },
});
