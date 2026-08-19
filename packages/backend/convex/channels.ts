import { query } from "./_generated/server";
import { canListDistributionClass } from "./lib/domain";

export const listPolicies = query({
  args: {},
  handler: async (ctx) => {
    const policies = await ctx.db.query("channelPolicies").collect();
    return policies.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const eligibleSkus = query({
  args: {},
  handler: async (ctx) => {
    const [policies, skus] = await Promise.all([
      ctx.db.query("channelPolicies").collect(),
      ctx.db.query("skus").collect(),
    ]);

    return policies
      .map((policy) => ({
        ...policy,
        eligibleSkus: skus
          .filter((sku) => sku.status === "active")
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
