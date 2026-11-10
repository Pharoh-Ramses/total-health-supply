import { staffQuery } from "./lib/access";
import { postingPolicy } from "./lib/qboJobs";
import { readTotals } from "./lib/queues";

function present(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

/** Exact queue totals from the transactional counters, plus which integrations are set up. Never secret values. */
export const totals = staffQuery({
  args: {},
  handler: async (ctx) => {
    const policy = await postingPolicy(ctx);
    return {
      totals: await readTotals(ctx),
      setup: {
        shipstation: present("SHIPSTATION_API_KEY") && present("SHIPSTATION_WAREHOUSE_ID"),
        wmsCommands: present("WMS_COMMAND_BEARER"),
        storefrontCommands: present("STOREFRONT_COMMAND_BEARER"),
        qboPosting: policy
          ? { kind: "configured" as const, environment: policy.environment, receipt: policy.receipt, manual: policy.manual, dispatch: policy.dispatch }
          : { kind: "unconfigured" as const },
      },
    };
  },
});
