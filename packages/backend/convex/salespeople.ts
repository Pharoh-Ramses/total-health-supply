import { v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { staffQuery } from "./lib/access";
import { actorV, refuse } from "./lib/command";

export const list = staffQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("salespeople").collect();
    const listed = await Promise.all(
      rows.map(async (row) => ({
        _id: row._id,
        name: row.name,
        email: row.email ?? null,
        active: row.active,
        clientCount: (
          await ctx.db
            .query("clients")
            .withIndex("by_salesperson", (q) => q.eq("signup.salespersonId", row._id))
            .collect()
        ).length,
      })),
    );
    return listed.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  },
});

/**
 * Adds a salesperson or edits one. An add whose name matches an existing
 * salesperson edits that one, so a repeated add converges on one row and
 * keeps the stored email when the add leaves it blank.
 */
export const save = internalMutation({
  args: { actor: actorV, salespersonId: v.optional(v.id("salespeople")), name: v.string(), email: v.optional(v.string()) },
  handler: async (ctx, args): Promise<Id<"salespeople">> => {
    const name = args.name.trim().replace(/\s+/g, " ");
    if (name === "") refuse("name_required", "Enter the salesperson's name.");
    const email = args.email?.trim().toLowerCase() || undefined;
    const fields = { name, email };

    const held = args.salespersonId
      ? await ctx.db.get(args.salespersonId)
      : (await ctx.db.query("salespeople").collect()).find((row) => row.name.toLowerCase() === name.toLowerCase());
    if (args.salespersonId && !held) refuse("not_found", "Salesperson not found.");
    if (!held) return await ctx.db.insert("salespeople", { ...fields, active: true });
    if (!args.salespersonId) fields.email ??= held.email;
    if (held.name !== fields.name || held.email !== fields.email) await ctx.db.patch(held._id, fields);
    return held._id;
  },
});

export const setActive = internalMutation({
  args: { actor: actorV, salespersonId: v.id("salespeople"), active: v.boolean() },
  handler: async (ctx, { salespersonId, active }) => {
    const held = await ctx.db.get(salespersonId);
    if (!held) refuse("not_found", "Salesperson not found.");
    if (held.active !== active) await ctx.db.patch(salespersonId, { active });
    return null;
  },
});
