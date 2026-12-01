import { internal } from "./_generated/api";
import { staffQuery } from "./lib/access";
import { postingPolicy } from "./lib/qboJobs";
import { readIntakeNewCounts, readTotals } from "./lib/queues";

function present(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

/** Exact queue totals from the transactional counters, plus pending review requests and integration setup. Never secret values. */
export const totals = staffQuery({
  args: {},
  handler: async (ctx) => {
    const connectionRead: Promise<{ kind: "none" | "one" | "several" }> = ctx.runQuery(
      internal.qboConnection.connectedOrg,
      {},
    );
    const [policy, connection, totals, intakeCounts, pendingClients, openPricing, requestedLinks] = await Promise.all([
      postingPolicy(ctx),
      connectionRead,
      readTotals(ctx),
      readIntakeNewCounts(ctx),
      ctx.db
        .query("clients")
        .withIndex("by_membership", (q) => q.eq("membership.status", "pending"))
        .collect(),
      ctx.db
        .query("priceRequests")
        .withIndex("by_status", (q) => q.eq("status.kind", "open"))
        .collect(),
      ctx.db
        .query("clientUserLinks")
        .withIndex("by_status", (q) => q.eq("status.kind", "requested"))
        .collect(),
    ]);
    const joinClients = await Promise.all(
      [...new Set(requestedLinks.map((row) => row.clientId))].map(async (id) => [id, await ctx.db.get(id)] as const),
    );
    const approvedClients = new Set(
      joinClients.filter(([, client]) => client?.membership?.status === "approved").map(([id]) => id),
    );
    const membership = pendingClients.length;
    const pricing = openPricing.length;
    const joinRequest = requestedLinks.filter((row) => approvedClients.has(row.clientId)).length;
    return {
      totals,
      requests: {
        membership,
        pricing,
        joinRequest,
        total: membership + pricing + joinRequest,
      },
      intake: {
        new: intakeCounts.newTotal,
      },
      setup: {
        shipstation: present("SHIPSTATION_API_KEY") && present("SHIPSTATION_WAREHOUSE_ID"),
        wmsCommands: present("WMS_COMMAND_BEARER"),
        storefrontCommands: present("STOREFRONT_COMMAND_BEARER"),
        qboConnected: connection.kind !== "none",
        qboPosting: policy
          ? { kind: "configured" as const, environment: policy.environment, receipt: policy.receipt, manual: policy.manual, dispatch: policy.dispatch }
          : { kind: "unconfigured" as const },
      },
    };
  },
});
