import { cronJobs } from "convex/server";

import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("retry ShipStation sends", { minutes: 10 }, internal.shipstation.sweep, {});
crons.interval("retry QuickBooks stock posts", { minutes: 15 }, internal.qboStock.sweep, {});

export default crons;
