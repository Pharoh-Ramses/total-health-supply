import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { cartLine } from "./lib/cartLine";

export const read = internalMutation({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const cart = await ctx.db
      .query("carts")
      .withIndex("by_id_hash", (q) => q.eq("idHash", id))
      .unique();
    if (!cart || cart.expiresAt <= Date.now()) return null;
    return { items: cart.items, revision: cart.revision };
  },
});

export const write = internalMutation({
  args: { id: v.string(), revision: v.number(), items: v.array(cartLine) },
  handler: async (ctx, { id, revision, items }) => {
    const cart = await ctx.db
      .query("carts")
      .withIndex("by_id_hash", (q) => q.eq("idHash", id))
      .unique();
    const now = Date.now();
    const current = cart && cart.expiresAt > now ? cart.revision : 0;
    if (revision !== current) return null;
    const next = {
      idHash: id,
      revision: Math.max(now, current + 1),
      expiresAt: now + 30 * 86400000,
      items,
    };
    if (cart) await ctx.db.replace(cart._id, next);
    else await ctx.db.insert("carts", next);
    return { count: items.reduce((total, item) => total + (item.needsQuantity ? 0 : item.quantity), 0) };
  },
});

export const expire = internalMutation({
  args: {},
  handler: async (ctx) => {
    const expired = await ctx.db
      .query("carts")
      .withIndex("by_expiry", (q) => q.lte("expiresAt", Date.now()))
      .take(32);
    for (const cart of expired) await ctx.db.delete(cart._id);
  },
});
