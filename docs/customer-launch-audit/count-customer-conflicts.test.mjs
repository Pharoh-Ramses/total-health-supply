import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
const script = fileURLToPath(new URL("./count-customer-conflicts.mjs", import.meta.url));
function count(input) {
  return spawnSync(process.execPath, [script, "sample"], { input, encoding: "utf8" });
}
test("counts conflicts by normalized email in one store without printing customer data", () => {
  const rows = [
    { email: "alex@example.test", wooCommerceId: 1, clientId: "a", clerkUserId: "user1" },
    { email: "Alex@example.test ", wooCommerceId: 2, clientId: "b", clerkUserId: "user2" },
    { email: "alex@example.test", storefrontId: "other" },
    { email: " " },
  ];
  const result = count(rows.map(row => JSON.stringify({ storefrontId: "sample", ordersCount: 1, ...row })).join("\n"));
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), { rows: 3, missingEmail: 1, nonCanonicalEmail: 1, duplicateEmails: 1, multipleWooIds: 1, multiplePractices: 1, multipleLogins: 1 });
  assert(!result.stdout.includes("alex"));
});
test("rejects malformed data and empty exports without echoing input", () => {
  for (const input of ["", "private-data", '{"email":"private-data"}']) {
    const result = count(input);
    assert.notEqual(result.status, 0);
    assert(!result.stderr.includes("private-data"));
  }
});
