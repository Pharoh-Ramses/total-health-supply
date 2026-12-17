import { cronJobs } from "convex/server";

import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("expire shopping carts", { minutes: 5 }, internal.carts.expire, {});

crons.interval("process automatic purchases", { minutes: 5 }, internal.recurring.sweep, {});

crons.interval("retry ShipStation sends", { minutes: 10 }, internal.shipstation.sweep, {});
crons.interval("retry QuickBooks stock posts", { minutes: 15 }, internal.qboStock.sweep, {});
crons.interval("sync WooCommerce changes", { minutes: 60 }, internal.syncs.scheduled, { source: "woo", mode: "changes" });
crons.daily("sync the whole WooCommerce catalog", { hourUTC: 10, minuteUTC: 0 }, internal.syncs.scheduled, { source: "woo", mode: "full" });
crons.interval("sync WooCommerce order changes", { minutes: 60 }, internal.syncs.scheduled, { source: "wooOrders", mode: "changes" });
crons.daily("sync every WooCommerce order", { hourUTC: 10, minuteUTC: 30 }, internal.syncs.scheduled, { source: "wooOrders", mode: "full" });
crons.interval("read QuickBooks items", { hours: 1 }, internal.syncs.scheduled, { source: "qbo", mode: "full" });

export default crons;
