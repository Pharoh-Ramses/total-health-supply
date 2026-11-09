import type { PaginationOptions, PaginationResult } from "convex/server";
import { v, type Infer } from "convex/values";

import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export const productViewV = v.union(v.literal("active"), v.literal("draft"), v.literal("archived"), v.literal("all"));
export type ProductView = Infer<typeof productViewV>;
export const searchByV = v.union(v.literal("name"), v.literal("sku"));

/**
 * Pages the whole catalog. Name search uses the title search index; SKU search
 * is a prefix range on the SKU index. Neither stops at a fixed row count.
 */
export async function skuPage(
  ctx: QueryCtx,
  input: { view: ProductView; search?: string; searchBy?: Infer<typeof searchByV>; paginationOpts: PaginationOptions },
): Promise<PaginationResult<Doc<"skus">>> {
  const search = input.search?.trim() ?? "";
  const view = input.view;
  if (search !== "" && input.searchBy === "sku") {
    const upper = `${search}￿`;
    const page = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.gte("sku", search).lt("sku", upper))
      .paginate(input.paginationOpts);
    return view === "all" ? page : { ...page, page: page.page.filter((row) => row.status === view) };
  }
  if (search !== "") {
    return await ctx.db
      .query("skus")
      .withSearchIndex("search_title", (q) => (view === "all" ? q.search("title", search) : q.search("title", search).eq("status", view)))
      .paginate(input.paginationOpts);
  }
  if (view === "all") return await ctx.db.query("skus").withIndex("by_sku").paginate(input.paginationOpts);
  return await ctx.db
    .query("skus")
    .withIndex("by_status_sku", (q) => q.eq("status", view))
    .paginate(input.paginationOpts);
}
