import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const intake = readFileSync(new URL("../convex/intake.ts", import.meta.url), "utf8");
const http = readFileSync(new URL("../convex/http.ts", import.meta.url), "utf8");

for (const name of ["accept", "claimSend", "recordNotice", "notify", "read", "listRecent"]) {
  assert.match(intake, new RegExp(`export const ${name} = internal`));
}
assert.equal(
  /\bexport const \w+ = (?:query|mutation|action)\(/.test(intake),
  false,
  "Intake functions stay off the public Convex API.",
);
assert.match(http, /function bearerMatches/);
assert.equal(http.includes("ctx.db"), false, "The HTTP action authenticates before any database call.");
assert.equal(http.includes("cheerful-crow-480"), false);

console.log("intake boundary ok");
