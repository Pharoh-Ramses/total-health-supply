import { query } from "./_generated/server";
import { canListDistributionClass } from "./lib/domain";
import { requireStaff } from "./lib/staff";

export const listPolicies = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const policies = await ctx.db.query("channelPolicies").take(32);
    return policies.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const eligibleSkus = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const [policies, otc, providerOnly] = await Promise.all([
      ctx.db.query("channelPolicies").take(32),
      ctx.db
        .query("skus")
        .withIndex("by_distribution_class", (q) => q.eq("distributionClass", "otc"))
        .take(32),
      ctx.db
        .query("skus")
        .withIndex("by_distribution_class", (q) =>
          q.eq("distributionClass", "provider_only"),
        )
        .take(32),
    ]);

    const sample = [...otc, ...providerOnly].filter(
      (sku) => sku.status === "active",
    );

    return policies
      .map((policy) => ({
        ...policy,
        eligibleSkus: sample
          .filter(
            (sku) =>
              canListDistributionClass(sku.distributionClass, {
                listsOtc: policy.listsOtc,
                listsProviderOnly: policy.listsProviderOnly,
                kind: policy.kind,
              }).ok,
          )
          .map((sku) => sku.sku),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});
