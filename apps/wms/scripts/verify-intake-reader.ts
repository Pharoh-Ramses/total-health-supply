import assert from "node:assert/strict";

import { readIntakeReceipt, readRecentIntake } from "../lib/read-intake";

let calls = 0;
async function fetchImpl(): Promise<Response> {
  calls += 1;
  return new Response("no");
}

assert.deepEqual(await readRecentIntake({}, fetchImpl), { available: false });
assert.deepEqual(
  await readRecentIntake(
    {
      INTAKE_BEARER: "fixture",
      INTAKE_SITE_URL: "https://cheerful-crow-480.convex.cloud",
    },
    fetchImpl,
  ),
  { available: false },
);
assert.deepEqual(
  await readIntakeReceipt("not an id", {
    INTAKE_BEARER: "fixture",
    INTAKE_SITE_URL: "http://127.0.0.1:3210",
  }, fetchImpl),
  { available: true, receipt: null },
);
assert.equal(calls, 0);

const recent = await readRecentIntake(
  { INTAKE_BEARER: "fixture", INTAKE_SITE_URL: "http://127.0.0.1:3210" },
  async () =>
    new Response(
      JSON.stringify({
        requests: [
          {
            receiptId: "jd7header",
            kind: "contact",
            recordedAt: 1,
            notice: "pending",
            label: "Standing order",
            email: "hidden@example.com",
            message: "secret",
          },
          {
            receiptId: "jd7quote",
            kind: "quote",
            recordedAt: 2,
            notice: "accepted",
            label: "Urgent Care North",
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
);
assert.equal(recent.available, true);
if (recent.available) {
  assert.deepEqual(
    recent.requests.map((request) => request.receiptId),
    ["jd7quote"],
  );
  assert.equal(JSON.stringify(recent.requests).includes("hidden@example.com"), false);
}

console.log("wms intake reader checks ok");
