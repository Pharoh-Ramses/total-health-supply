import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/!(*.*.*)*.*s");
const MAX_DEPTH = 4;
const actor = { userId: "verifier", orgId: "admin" };
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-09T12:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });
const SKU = "VERIFY-STOCK";
type Harness = Awaited<ReturnType<typeof fresh>>;
type Scenario = { onHand: number; qbOnHand: number; duplicateLines: boolean };
type Action =
  | { kind: "submit" | "ship" | "cancel"; order: "A" | "B" }
  | { kind: "adjust"; onHand: number };

async function fresh(scenario: Scenario) {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const locationId = await ctx.db.insert("locations", {
      code: "MAIN", name: "Main", kind: "warehouse", isDefault: true,
    });
    const skuId = await ctx.db.insert("skus", {
      sku: SKU, title: "Verification stock", slug: "verify-stock",
      distributionClass: "otc", status: "active", weightOz: 1, qbOnHand: scenario.qbOnHand,
    });
    await ctx.db.insert("inventoryLevels", {
      skuId, locationId, onHand: scenario.onHand, reserved: 0,
    });
    const clientId = await ctx.db.insert("clients", {
      slug: "verify", name: "Verification", status: "active",
      listsOtc: true, listsProviderOnly: false, hideSupplierIdentity: true,
    });
    const storefrontId = await ctx.db.insert("storefronts", {
      slug: "ths", name: "Verification", status: "active", clientId,
      activeListingCount: 1, inStockListingCount: 1,
    });
    await ctx.db.insert("wholesalePrices", { clientId, skuId, unitPrice: 1 });
    await ctx.db.insert("storefrontListings", {
      storefrontId, skuId, sku: SKU, slug: "verify-stock", title: "Verification stock",
      brandSlug: "", distributionClass: "otc", searchText: "verification stock",
      retailPrice: 1, onHand: scenario.onHand, reserved: 0,
      available: scenario.onHand, inStock: true, listIndex: 0, categories: [], active: true,
    });
  });
  return t;
}

async function snapshot(t: Harness) {
  return t.run(async (ctx) => ({
    locations: await ctx.db.query("locations").collect(),
    skus: await ctx.db.query("skus").collect(),
    inventoryLevels: await ctx.db.query("inventoryLevels").collect(),
    inventoryMovements: await ctx.db.query("inventoryMovements").collect(),
    clients: await ctx.db.query("clients").collect(),
    storefronts: await ctx.db.query("storefronts").collect(),
    wholesalePrices: await ctx.db.query("wholesalePrices").collect(),
    storefrontListings: await ctx.db.query("storefrontListings").collect(),
    fulfillmentOrders: await ctx.db.query("fulfillmentOrders").collect(),
    fulfillmentLines: await ctx.db.query("fulfillmentLines").collect(),
    procurementTasks: await ctx.db.query("procurementTasks").collect(),
    brands: await ctx.db.query("brands").collect(),
    categories: await ctx.db.query("categories").collect(),
    skuCategories: await ctx.db.query("skuCategories").collect(),
    storefrontOrders: await ctx.db.query("storefrontOrders").collect(),
    storefrontCustomers: await ctx.db.query("storefrontCustomers").collect(),
    shipstationJobs: await ctx.db.query("shipstationJobs").collect(),
    qboStockJobs: await ctx.db.query("qboStockJobs").collect(),
    queueCounts: await ctx.db.query("queueCounts").collect(),
  }));
}
type Snapshot = Awaited<ReturnType<typeof snapshot>>;

// Preserve every stored field and insertion order except generated IDs and creation times.
// None of the covered mutation decisions depend on either. Keep references between rows.
function stateKey(state: Snapshot) {
  const ids = new Map<string, string>();
  for (const [table, rows] of Object.entries(state)) {
    rows.forEach((row, i) => ids.set(row._id, `${table}:${i}`));
  }
  return JSON.stringify(state, (key, value: unknown) => {
    if (key === "_creationTime") return undefined;
    return typeof value === "string" ? (ids.get(value) ?? value) : value;
  });
}

function conservation(state: Snapshot, scenario: Scenario): string | undefined {
  let reserved = 0;
  for (const order of state.fulfillmentOrders) {
    const lines = state.fulfillmentLines.filter((line) => line.orderId === order._id);
    const expectedCount = order.externalOrderId === "A" && scenario.duplicateLines ? 2 : 1;
    if (lines.length !== expectedCount) return "An order lost or duplicated its requested lines.";
    for (const line of lines) {
      if (line.quantity !== 1 || line.shipQty === undefined || line.procureQty === undefined ||
          line.shipQty < 0 || line.procureQty < 0 || line.shipQty + line.procureQty !== 1) {
        return "A requested unit was lost or allocated more than once in the ship/procure split.";
      }
      if (order.status !== "cancelled" && order.status !== "shipped") reserved += line.shipQty;
    }
  }
  let onHand = scenario.onHand;
  for (const movement of state.inventoryMovements) {
    if (movement.type === "adjust") onHand = movement.quantity;
    if (movement.type === "ship") onHand -= movement.quantity;
  }
  const [level] = state.inventoryLevels;
  const [sku] = state.skus;
  if (!level || !sku) return "The inventory level or SKU disappeared.";
  if (level.reserved !== reserved) {
    return `Open fulfillment lines promise ${reserved} reserved units, but inventoryLevels.reserved is ${level.reserved}.`;
  }
  if (level.onHand !== onHand || onHand < 0 || reserved < 0 || reserved > onHand) {
    return `Stock disagrees with its movement ledger: actual onHand=${level.onHand}, ledger=${onHand}, reserved=${reserved}.`;
  }
  if (sku.qbOnHand !== scenario.qbOnHand) {
    return `Legacy QuickBooks evidence changed: qbOnHand=${sku.qbOnHand}, expected=${scenario.qbOnHand}.`;
  }
}

const expectedRejections = new Set(["below_reserved", "dispatched", "not_reserved", "shipstation_in_flight", "unpaid", "awaiting_stock", "not_sent", "cancelled", "shipped", "not_ready", "short", "over_release"]);
function rejectionCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object" || !("data" in error)) return undefined;
  const data: unknown = typeof error.data === "string" ? JSON.parse(error.data) : error.data;
  return data && typeof data === "object" && "code" in data && typeof data.code === "string" ? data.code : undefined;
}

type StepResult = { disabled: true } | {
  disabled: false;
  after: Snapshot;
  problem?: string;
  rejection?: string;
};

async function step(t: Harness, scenario: Scenario, action: Action): Promise<StepResult> {
  const before = await snapshot(t);
  const order = action.kind === "adjust" ? undefined :
    before.fulfillmentOrders.find((row) => row.externalOrderId === action.order);
  if ((action.kind === "ship" || action.kind === "cancel") && !order) return { disabled: true };
  let retry = false;
  let forbidden = false;
  if (order && action.kind !== "adjust") {
    retry = action.kind === "submit" ||
      (action.kind === "ship" && order.status === "shipped") ||
      (action.kind === "cancel" && order.status === "cancelled");
    forbidden = (action.kind === "ship" && order.status === "cancelled") ||
      (action.kind === "cancel" && order.status === "shipped");
  }
  let rejection: string | undefined;
  let returnedOrderId: unknown;
  try {
    switch (action.kind) {
      case "submit":
        {
          const quantity = action.order === "A" && scenario.duplicateLines ? 2 : 1;
          const address = { firstName: "Verification", lastName: "Buyer", address1: "1 Test Street", city: "Test", state: "TX", postcode: "75001", country: "US" };
          const result = await t.mutation(internal.fulfillment.acceptCheckout, {
            clerkUserId: "buyer", email: "verify@example.com", squarePaymentId: action.order,
            paymentStatus: "COMPLETED", total: quantity, environment: "sandbox", billing: address, shipping: address,
            lineItems: Array.from({ length: quantity }, () => ({ sku: SKU, title: "Stock", slug: "verify-stock", quantity: 1, unitPrice: 1, lineTotal: 1, purchaseType: "one_time" as const })),
          });
          returnedOrderId = result.fulfillment.kind === "accepted" ? result.fulfillment.orderId : undefined;
        }
        break;
      case "ship":
      case "cancel":
        if (!order) throw new Error("Explorer enabled an action without an order.");
        if (action.kind === "ship") {
          await t.mutation(internal.fulfillment.markDispatched, { actor, orderId: order._id });
        } else {
          await t.mutation(internal.fulfillment.cancel, { actor, orderId: order._id });
        }
        break;
      case "adjust":
        await t.mutation(internal.inventory.setCount, { actor, skuId: before.skus[0]._id, expectedMovementId: before.inventoryLevels[0].lastPhysicalMovementId ?? null, onHand: action.onHand, reason: "Counted in verification" });
        break;
    }
  } catch (error) {
    const code = rejectionCode(error);
    if (!code || !expectedRejections.has(code)) throw error;
    rejection = code;
  }
  const after = await snapshot(t);
  let problem: string | undefined;
  if (retry && (rejection || JSON.stringify(before) !== JSON.stringify(after) ||
      (action.kind === "submit" && returnedOrderId !== order?._id))) {
    problem = "retry-terminal-safety: Repeating a completed operation changed the database, changed its order ID, or failed.";
  } else if (forbidden && !rejection) {
    problem = "retry-terminal-safety: A shipped order was cancelled or a cancelled order was shipped.";
  } else if (rejection && JSON.stringify(before) !== JSON.stringify(after)) {
    problem = "retry-terminal-safety: A rejected mutation left partial writes.";
  } else {
    const violation = conservation(after, scenario);
    if (violation) problem = `stock-conservation: ${violation}`;
  }
  return { disabled: false, after, problem, rejection };
}

function label(action: Action) {
  return action.kind === "adjust" ? `inventory.adjust(onHand=${action.onHand})` :
    `fulfillment.${action.kind}(${action.order})`;
}

async function explore(adjustments: boolean) {
  if (process.env.SHIPSTATION_TEST_SCHEDULE === "1") {
    throw new Error("Unset SHIPSTATION_TEST_SCHEDULE: this check excludes background actions.");
  }
  const findings = new Map<string, { depth: number; message: string }>();
  let transitions = 0;
  let states = 0;
  for (const onHand of [1, 2]) {
    for (let qbOnHand = 0; qbOnHand <= onHand; qbOnHand++) {
      for (const duplicateLines of [false, true]) {
        const scenario = { onHand, qbOnHand, duplicateLines };
        const root = await fresh(scenario);
        const initial = await snapshot(root);
        const initialProblem = conservation(initial, scenario);
        if (initialProblem) throw new Error(initialProblem);
        const seen = new Set([stateKey(initial)]);
        const queue: Action[][] = [[]];
        const orders: Array<"A" | "B"> = ["A", "B"];
        const commands: Array<"submit" | "ship" | "cancel"> = ["submit", "ship", "cancel"];
        const actions: Action[] = orders.flatMap((order) => commands.map((kind) => ({ kind, order })));
        if (adjustments) actions.push({ kind: "adjust", onHand: 0 }, { kind: "adjust", onHand: 1 }, { kind: "adjust", onHand: 2 });
        for (let index = 0; index < queue.length; index++) {
          const trace = queue[index];
          if (trace.length >= MAX_DEPTH) continue;
          for (const action of actions) {
            const t = await fresh(scenario);
            for (const previous of trace) {
              const replay = await step(t, scenario, previous);
              if (replay.disabled || replay.problem) throw new Error("A previously safe prefix did not replay.");
            }
            const result = await step(t, scenario, action);
            if (result.disabled) continue;
            transitions++;
            const nextTrace = [...trace, action];
            if (result.problem) {
              const property = result.problem.split(":", 1)[0];
              if (nextTrace.length < (findings.get(property)?.depth ?? Infinity)) {
                findings.set(property, { depth: nextTrace.length,
                  message: `${result.problem}\nInitial: ${JSON.stringify(scenario)}\n` +
                    `Shortest trace: ${nextTrace.map(label).join(" -> ")}` });
              }
              // Stop at the violating frontier. Claims cover prefixes that remain safe.
              continue;
            }
            const key = stateKey(result.after);
            if (!seen.has(key)) {
              seen.add(key);
              queue.push(nextTrace);
            }
          }
        }
        states += seen.size;
      }
    }
  }
  console.info(JSON.stringify({ scope: adjustments ? "with-adjustments" : "lifecycle", scenarios: 10,
    maxDepth: MAX_DEPTH, states, transitions, violations: [...findings.keys()] }));
  expect([...findings.values()].map((finding) => finding.message),
    "Bounded exhaustive fulfillment counterexamples").toEqual([]);
}

test("fulfillment lifecycle conserves stock and retries are idempotent", () => explore(false));
test("fulfillment with adjustments conserves stock and retries are idempotent", () => explore(true));
