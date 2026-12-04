import { internal } from "./_generated/api";
import { staffQuery } from "./lib/access";
import { businessDay, licensesOf, RX_WORKLISTS, rxStanding, waitsOnStaff, type RxWorklist } from "./lib/licenses";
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
    const [policy, connection, totals, intakeCounts, pendingClients, openPricing, requestedLinks, rxClients] = await Promise.all([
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
      ctx.db
        .query("clients")
        .withIndex("by_rx_requested", (q) => q.gt("rxRequestedAt", 0))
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
    // A pending client's Rx request is answered on its membership card, so only the others count here.
    const rxRequest = rxClients
      .filter((client) => client.membership?.status !== "pending")
      .reduce((sum, client) => sum + licensesOf(client).filter(waitsOnStaff).length, 0);
    return {
      totals,
      requests: {
        membership,
        pricing,
        joinRequest,
        rxRequest,
        total: membership + pricing + joinRequest + rxRequest,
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

/** How many clients sit on each staff Rx worklist, for the overview's to-do tile. Keys match `RX_WORKLISTS`. */
export const rxCounts = staffQuery({
  args: {},
  handler: async (ctx): Promise<Record<RxWorklist, number>> => {
    const today = businessDay(Date.now());
    const lists = Object.keys(RX_WORKLISTS) as RxWorklist[];
    const counts: Record<RxWorklist, number> = { requested: 0, license_needed: 0, expiring: 0, expired: 0 };
    for await (const client of ctx.db.query("clients")) {
      const rx = rxStanding(licensesOf(client), client.rxHistory, today);
      const membershipStatus = client.membership?.status ?? null;
      for (const list of lists) if (RX_WORKLISTS[list](rx, today, membershipStatus)) counts[list] += 1;
    }
    return counts;
  },
});
