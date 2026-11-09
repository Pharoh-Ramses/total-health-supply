import { expect, test } from "vitest";

import { collectInventory, type Fetched } from "./collect";
import type { ReadPage, ReadStarted } from "./protocol";

const start: ReadStarted = {
  kind: "started",
  environment: "production",
  realmId: "123",
  companyName: "Clinic",
  startedAt: 1,
  expiresAt: 2,
  qboCount: 1,
  qboSource: { kind: "saved", finishedAt: 1_762_700_000_000 },
  cursors: { levels: "levels-0", skus: "skus-0", qbo: "qbo-0" },
};

const sku = (id: string) => ({ id, sku: id.toUpperCase(), title: id, status: "active" as const, qboItemId: null });
const item = { id: "1", name: "A", fullName: "A", sku: "s1", type: "Inventory", active: true, trackQtyOnHand: true, qtyOnHand: 2 };

function serve(pages: Record<string, ReadPage | "fail">) {
  const asked: string[] = [];
  const fetchPage = async (cursor: string): Promise<Fetched<string>> => {
    asked.push(cursor);
    const page = pages[cursor];
    if (page === undefined) throw new Error(`unexpected cursor ${cursor}`);
    return page === "fail" ? { kind: "failed", failure: "network" } : { kind: "page", page };
  };
  return { asked, fetchPage };
}

const levels: ReadPage = { kind: "levels", page: 0, rows: [{ skuId: "s1", location: "counted", onHand: 2 }], next: null };
const qboLast: ReadPage = { kind: "qbo_last", page: 0, items: [item], countAtEnd: 1 };

test("pages from every source combine into one comparison once all of them end", async () => {
  const { asked, fetchPage } = serve({
    "levels-0": levels,
    "skus-0": { kind: "skus", page: 0, rows: [sku("s1")], next: "skus-1" },
    "skus-1": { kind: "skus", page: 1, rows: [sku("s2")], next: null },
    "qbo-0": qboLast,
  });
  const outcome = await collectInventory(start, fetchPage, { now: () => 9 });
  expect(outcome).toMatchObject({
    kind: "complete",
    report: {
      finishedAt: 9,
      qboSource: { kind: "saved", finishedAt: 1_762_700_000_000 },
      wms: { skus: 2, levels: 1, pages: 3 },
      qbo: { items: 1, pages: 1 },
    },
  });
  if (outcome.kind !== "complete") return;
  expect(outcome.report.rows.map((row) => row.kind)).toEqual(["equal", "only_wms"]);
  expect(asked.indexOf("levels-0")).toBeLessThan(asked.indexOf("skus-0"));
});

test("a page out of order or from another source stops the read", async () => {
  const skipped = serve({ "levels-0": { ...levels, page: 1 }, "qbo-0": qboLast });
  expect(await collectInventory(start, skipped.fetchPage)).toEqual({
    kind: "stopped",
    stop: { kind: "unexpected_page", source: "levels", page: 0 },
  });
  const crossed = serve({ "levels-0": levels, "skus-0": qboLast, "qbo-0": qboLast });
  expect(await collectInventory(start, crossed.fetchPage)).toEqual({
    kind: "stopped",
    stop: { kind: "unexpected_page", source: "skus", page: 0 },
  });
});

test("a repeated SKU record or a failed request ends both chains without a report", async () => {
  const repeated = serve({
    "levels-0": levels,
    "skus-0": { kind: "skus", page: 0, rows: [sku("s1")], next: "skus-1" },
    "skus-1": { kind: "skus", page: 1, rows: [sku("s1")], next: null },
    "qbo-0": qboLast,
  });
  expect(await collectInventory(start, repeated.fetchPage)).toEqual({
    kind: "stopped",
    stop: { kind: "duplicate_id", source: "skus", id: "s1" },
  });
  const failed = serve({
    "levels-0": "fail",
    "qbo-0": { kind: "qbo", page: 0, items: [item], next: "qbo-1" },
    "qbo-1": qboLast,
  });
  expect(await collectInventory(start, failed.fetchPage)).toEqual({ kind: "failed", failure: "network" });
  expect(failed.asked).not.toContain("skus-0");
  expect(failed.asked).not.toContain("qbo-1");
});
