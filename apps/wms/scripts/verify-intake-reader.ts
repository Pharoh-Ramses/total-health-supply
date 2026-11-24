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
          {
            receiptId: "jd7individual",
            kind: "individual",
            recordedAt: 3,
            notice: "pending",
            label: "Alex Rivera",
          },
          {
            receiptId: "jd7credit",
            kind: "credit_application",
            recordedAt: 4,
            notice: "accepted",
            label: "Summit Medical Group",
          },
          {
            receiptId: "jd7unknown",
            kind: "unsupported_form",
            recordedAt: 5,
            notice: "accepted",
            label: "Unknown Form",
          },
          {
            receiptId: "jd7leakedcredit",
            kind: "credit_application",
            recordedAt: 6,
            notice: "accepted",
            label: "Leaked Credit",
            email: "leak@example.com",
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
);
assert.equal(recent.available, true);
if (recent.available) {
  assert.deepEqual(
    recent.requests.map((request) => [request.receiptId, request.kind]),
    [
      ["jd7quote", "quote"],
      ["jd7individual", "individual"],
      ["jd7credit", "credit_application"],
    ],
  );
  assert.equal(JSON.stringify(recent.requests).includes("hidden@example.com"), false);
  assert.equal(JSON.stringify(recent.requests).includes("leak@example.com"), false);
}

const individualReceipt = await readIntakeReceipt(
  "jd7individual",
  { INTAKE_BEARER: "fixture", INTAKE_SITE_URL: "http://127.0.0.1:3210" },
  async () =>
    new Response(
      JSON.stringify({
        receipt: {
          receiptId: "jd7individual",
          notice: "accepted",
          providerStatus: 200,
          recordedAt: 3,
          intake: {
            kind: "individual",
            firstName: "Alex",
            lastName: "Rivera",
            email: "alex@example.com",
            phone: "512-555-0142",
            paymentMethod: "insurance",
          },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
);
assert.equal(individualReceipt.available, true);
if (individualReceipt.available) {
  assert.equal(individualReceipt.receipt?.intake.kind, "individual");
}

const creditReceipt = await readIntakeReceipt(
  "jd7credit",
  { INTAKE_BEARER: "fixture", INTAKE_SITE_URL: "http://127.0.0.1:3210" },
  async () =>
    new Response(
      JSON.stringify({
        receipt: {
          receiptId: "jd7credit",
          notice: "accepted",
          providerStatus: 200,
          recordedAt: 4,
          intake: {
            kind: "credit_application",
            businessName: "Summit Medical Group",
            businessType: "Clinic",
            legalForm: "llc",
            inBusinessSince: "2018",
            address: {
              street: "100 Main St",
              city: "Austin",
              state: "TX",
              postalCode: "78701",
            },
            applicantName: "Jordan Lee",
            applicantTitle: "Controller",
            email: "jordan@summit.example",
            phone: "512-555-0199",
            bankReference: { institutionName: "First State Bank" },
            tradeReferences: [{ companyName: "MedLine", phone: "800-555-0100" }],
            termsAccepted: true,
          },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
);
assert.equal(creditReceipt.available, true);
if (creditReceipt.available) {
  assert.equal(creditReceipt.receipt?.intake.kind, "credit_application");
}

const unknownReceipt = await readIntakeReceipt(
  "jd7unknown",
  { INTAKE_BEARER: "fixture", INTAKE_SITE_URL: "http://127.0.0.1:3210" },
  async () =>
    new Response(
      JSON.stringify({
        receipt: {
          receiptId: "jd7unknown",
          notice: "accepted",
          providerStatus: 200,
          recordedAt: 5,
          intake: { kind: "unsupported_form" },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
);
assert.deepEqual(unknownReceipt, { available: true, receipt: null });

console.log("wms intake reader checks ok");
