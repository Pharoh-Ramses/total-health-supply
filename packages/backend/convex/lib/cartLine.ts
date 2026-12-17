import { v } from "convex/values";

export const cartLine = v.object({
  key: v.string(),
  productId: v.string(),
  slug: v.string(),
  title: v.string(),
  sku: v.union(v.string(), v.null()),
  variationWooCommerceId: v.union(v.number(), v.null()),
  quantity: v.number(),
  needsQuantity: v.optional(v.boolean()),
  purchaseType: v.union(v.literal("one_time"), v.literal("subscribe")),
  subscriptionFrequency: v.union(
    v.literal("weekly"),
    v.literal("biweekly"),
    v.literal("monthly"),
    v.null(),
  ),
});
