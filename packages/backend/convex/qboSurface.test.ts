import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";

import * as bridge from "./qboBridge";
import * as catalog from "./qboCatalog";
import * as connection from "./qboConnection";
import * as saves from "./qboSaved";
import * as intuit from "./lib/qbo/intuit";

test("QuickBooks Convex exports stay internal, and Intuit calls stay named", () => {
  expect(Object.keys(connection).sort()).toEqual([
    "acquireAccess",
    "connectedOrg",
    "consumeAuthorization",
    "forget",
    "openAuthorization",
    "recordCheck",
    "settleAttempt",
    "snapshot",
    "storeGrant",
  ]);
  expect(Object.keys(catalog).sort()).toEqual(["levelPage", "skuPage"]);
  expect(Object.keys(saves).sort()).toEqual(["begin", "commit", "current", "header", "page", "sweep"]);
  for (const value of [...Object.values(connection), ...Object.values(catalog), ...Object.values(saves)]) {
    expect("isInternal" in value && value.isInternal).toBe(true);
    expect("isPublic" in value).toBe(false);
    const isMutation = "isMutation" in value && value.isMutation === true;
    const isQuery = "isQuery" in value && value.isQuery === true;
    expect(isMutation || isQuery).toBe(true);
  }
  expect("isHttp" in bridge.handle && bridge.handle.isHttp).toBe(true);
  expect(Object.keys(bridge).sort()).toEqual(["beginItemRead", "handle", "postStockAdjustment", "readItemRange", "withAccessToken"]);
  expect(Object.keys(intuit).sort()).toEqual([
    "INTUIT",
    "ITEM_PAGE",
    "IntuitApp",
    "authorizeUrl",
    "countItems",
    "exchangeCode",
    "getCompanyInfo",
    "intuitAppFromEnv",
    "postInventoryAdjustment",
    "readItemPage",
    "refreshTokens",
  ]);
});

test("only the owning module names each QuickBooks table", () => {
  const root = import.meta.dirname;
  const files = walk(root).filter((file) => !file.endsWith(".test.ts"));
  const owners: Record<string, string> = {
    qboAuthorizations: "qboConnection.ts",
    qboConnections: "qboConnection.ts",
    qboBridgeRequests: "qboConnection.ts",
    qboSaves: "qboSaved.ts",
    qboSavedItems: "qboSaved.ts",
    qboSaveIdChunks: "qboSaved.ts",
  };
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const base = path.basename(file);
    for (const [table, owner] of Object.entries(owners)) {
      if (!new RegExp(`\\b${table}\\b`).test(text)) continue;
      expect([owner, "schema.ts"]).toContain(base);
    }
    if (text.includes("lib/qbo/vault") || text.includes("lib/qbo/intuit")) {
      expect(base).toBe("qboBridge.ts");
    }
  }
});

function walk(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "_generated" || entry === "node_modules") continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...walk(full));
    else if (entry.endsWith(".ts")) found.push(full);
  }
  return found;
}
