import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseIntake } from "@ths/backend/intake";

import { isReservedSlug } from "../lib/cms/paths";
import { m3CreateMutations, m3SeedDocuments } from "../lib/cms/m3-pages";
import { defaultHomepageContent } from "../lib/content/homepage-defaults";
import {
  isUnreviewedExpiryTitle,
  orderCuratedHighlights,
  suppliesHeading,
} from "../lib/featured-supplies";
import type { PublicHighlight } from "../lib/highlights";
import { networkRateKey, submitIntake } from "../lib/intake-server";
import { ORDERING_STEPS } from "../lib/ordering";
import { postIntake } from "../lib/post-intake";
import { HOME_FAQS } from "../lib/seo/home-faqs";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const origin = "http://127.0.0.1:3003";
const bearer = "fixture-bearer";
const site = "http://127.0.0.1:3210";
const attemptId = "00000000-0000-4000-8000-000000000001";
const contact = {
  kind: "contact",
  name: "Ada Lovelace",
  email: "Ada@Example.com",
  message: "Need a standing order.",
  subject: "Standing order",
};
const parsed = parseIntake(contact);
if (!parsed.ok) throw new Error("contact fixture should parse");
const intake = parsed.intake;
const canonical = parsed.canonical;

const configured = {
  INTAKE_ALLOWED_ORIGINS: origin,
  INTAKE_BEARER: bearer,
  INTAKE_SITE_URL: site,
  INTAKE_LOCAL_NETWORK_ID: "loopback-fixture",
  SENDGRID_API_KEY: "must-not-be-used-by-next",
};

const calls: string[] = [];

function jsonRequest(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(`${origin}/api/intake`, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function payload(extra: Record<string, unknown> = {}) {
  return { attemptId, website: "", intake, ...extra };
}

async function unusedFetch(): Promise<Response> {
  throw new Error("fetch should not run");
}

const missing = await submitIntake(jsonRequest(payload()), {
  env: {},
  fetchImpl: unusedFetch,
});
assert.equal(missing.status, 503);
assert.equal(missing.body.outcome, "unavailable");

const wrongOrigin = await submitIntake(
  jsonRequest(payload(), { origin: "https://evil.example" }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(wrongOrigin.status, 403);
assert.equal(wrongOrigin.body.outcome, "invalid");

const plain = await submitIntake(
  new Request(`${origin}/api/intake`, {
    method: "POST",
    headers: { origin, "content-type": "text/plain" },
    body: "{}",
  }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(plain.status, 415);

const broken = await submitIntake(
  new Request(`${origin}/api/intake`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: "{",
  }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(broken.status, 400);

const honeypot = await submitIntake(jsonRequest({ ...payload(), website: "https://spam.example" }), {
  env: configured,
  fetchImpl: unusedFetch,
});
assert.equal(honeypot.status, 400);
assert.equal(honeypot.body.outcome, "invalid");

const commerce = await submitIntake(
  jsonRequest({
    attemptId,
    website: "",
    intake: { ...contact, price: "12.85" },
  }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(commerce.status, 400);

const oversized = await submitIntake(
  jsonRequest({ ...payload(), pad: "x".repeat(9000) }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(oversized.status, 413);

const cloud = await submitIntake(jsonRequest(payload()), {
  env: { ...configured, INTAKE_SITE_URL: "https://cheerful-crow-480.convex.cloud" },
  fetchImpl: unusedFetch,
});
assert.equal(cloud.status, 503);

const noNetwork = await submitIntake(jsonRequest(payload()), {
  env: { ...configured, INTAKE_LOCAL_NETWORK_ID: "" },
  fetchImpl: unusedFetch,
});
assert.equal(noNetwork.status, 503);

const captured: { body: Record<string, unknown> | null } = { body: null };
const recorded = await submitIntake(
  jsonRequest(payload(), { "x-forwarded-for": "203.0.113.8" }),
  {
    env: configured,
    fetchImpl: async (input, init) => {
      calls.push(String(input));
      captured.body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          outcome: "recorded",
          receiptId: "jd7recorded",
          notice: "pending",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  },
);
assert.equal(recorded.status, 200);
assert.equal(recorded.body.outcome, "recorded");
const sent = captured.body;
if (!sent) throw new Error("intake request was not forwarded");
assert.deepEqual(Object.keys(sent).sort(), ["attemptId", "canonical", "rateKey"]);
assert.equal(sent.canonical, canonical);
assert.equal(sent.rateKey, await networkRateKey("loopback-fixture", bearer));
assert.equal(String(sent.rateKey).includes("203.0.113.8"), false);
assert.equal(calls.some((url) => url.includes("sendgrid") || url.includes(".convex.cloud")), false);
assert.equal(calls[0], `${site}/intake`);

for (const status of [401, 404]) {
  const unavailable = await submitIntake(jsonRequest(payload()), {
    env: configured,
    fetchImpl: async () => new Response("{}", { status }),
  });
  assert.equal(unavailable.status, 503, String(status));
}

const lost = await submitIntake(jsonRequest(payload()), {
  env: configured,
  fetchImpl: async () => {
    throw new Error("ECONNREFUSED");
  },
});
assert.equal(lost.status, 504);
assert.equal(lost.body.outcome, "unconfirmed");

const ambiguous = await submitIntake(jsonRequest(payload()), {
  env: configured,
  fetchImpl: async () => new Response("upstream", { status: 200 }),
});
assert.equal(ambiguous.status, 504);

for (const malformed of [
  { outcome: "recorded" },
  { outcome: "recorded", receiptId: "", notice: "pending" },
  { outcome: "replay", receiptId: "jd7recorded", notice: "delivered" },
  { error: "upstream unavailable" },
]) {
  const fetchMalformed = async () => new Response(JSON.stringify(malformed), { status: 200 });
  const browserResult = await postIntake(contact, { attemptId, canonical }, "", fetchMalformed);
  assert.equal(browserResult.ok, false, JSON.stringify(malformed));
  if (!browserResult.ok) {
    assert.equal(browserResult.outcome, "unconfirmed");
    assert.equal(browserResult.identity.attemptId, attemptId);
    assert.match(browserResult.message, /Retry these same details/);
  }
  const serverResult = await submitIntake(jsonRequest(payload()), {
    env: configured,
    fetchImpl: fetchMalformed,
  });
  assert.equal(serverResult.status, 504, JSON.stringify(malformed));
}

const slow = await submitIntake(jsonRequest(payload()), {
  env: configured,
  deadlineMs: 20,
  fetchImpl: (_input, init) =>
    new Promise((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) {
        reject(new Error("missing deadline"));
        return;
      }
      signal.addEventListener("abort", () => {
        reject(new DOMException("The operation was aborted", "AbortError"));
      });
    }),
});
assert.equal(slow.status, 504);

const proxyEnv = {
  ...configured,
  INTAKE_TRUST_PROXY: "1",
  INTAKE_LOCAL_NETWORK_ID: "",
};
const proxied: { body: Record<string, unknown> | null } = { body: null };
await submitIntake(
  jsonRequest(payload(), { "x-forwarded-for": "203.0.113.8, 10.0.0.1" }),
  {
    env: proxyEnv,
    fetchImpl: async (_input, init) => {
      proxied.body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({ outcome: "replay", receiptId: "jd7recorded", notice: "pending" }),
        { status: 200 },
      );
    },
  },
);
if (!proxied.body) throw new Error("trusted proxy request was not forwarded");
assert.equal(proxied.body.rateKey, await networkRateKey("203.0.113.8", bearer));
assert.equal(String(proxied.body.rateKey).includes("203.0.113.8"), false);

const first = await postIntake(contact, { attemptId: null, canonical: null }, "", async () => {
  throw new Error("closed");
});
assert.equal(first.ok, false);
if (!first.ok) {
  const again = await postIntake(contact, first.identity, "", async () => {
    throw new Error("closed");
  });
  assert.equal(again.ok, false);
  if (!again.ok) {
    assert.equal(again.identity.attemptId, first.identity.attemptId);
    assert.equal(again.outcome, "unconfirmed");
  }
  const changed = await postIntake(
    { ...contact, message: "A different message." },
    first.identity,
    "",
    async () => {
      throw new Error("closed");
    },
  );
  assert.equal(changed.ok, false);
  if (!changed.ok) assert.notEqual(changed.identity.attemptId, first.identity.attemptId);
}

const saved = await postIntake(contact, { attemptId: null, canonical: null }, "", async () => {
  return new Response(
    JSON.stringify({ outcome: "recorded", receiptId: "jd7recorded", notice: "pending" }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
});
assert.equal(saved.ok, true);
if (saved.ok) {
  assert.equal(saved.identity.attemptId, null);
  assert.equal(saved.message.includes("Message sent"), false);
  assert.match(saved.message, /recorded/i);
}

assert.equal(suppliesHeading("Best sellers this week"), "Featured supplies");
assert.equal(suppliesHeading("Most popular gloves"), "Featured supplies");
assert.equal(suppliesHeading("Clinic gloves"), "Clinic gloves");
assert.equal(isUnreviewedExpiryTitle("Nitrile gloves EXP 7-31-2025"), true);
assert.equal(isUnreviewedExpiryTitle("Nitrile exam gloves"), false);
const curated = orderCuratedHighlights(
  ["missing", "held", "kept", "held"],
  [highlight("held", "Gloves EXP 7-31-2025"), highlight("kept", "Procedure masks")],
);
assert.deepEqual(curated.products.map((item) => item.id), ["kept"]);
assert.deepEqual(curated.missing, ["missing"]);
assert.deepEqual(curated.heldForReview, ["held"]);

const ordering = ORDERING_STEPS.map((step) => `${step.title} ${step.text}`).join(" ");
assert.match(ordering, /Payment clears first/);
assert.match(ordering, /warehouse/);
assert.match(ordering, /not a promise of immediate dispatch|does not mean the item is on the shelf/);
const stock = HOME_FAQS.find((item) => item.question.includes("stock"));
assert.match(stock?.answer ?? "", /Payment clears before we purchase or ship/);
assert.match(stock?.answer ?? "", /not a promise of immediate dispatch/);
assert.equal(JSON.stringify(defaultHomepageContent).includes("ready to ship"), false);

const documents = m3SeedDocuments();
assert.equal(documents.length, 2);
assert.equal(documents.every((document) => document.draftId.startsWith("drafts.")), true);
const created = m3CreateMutations(documents, new Set());
assert.equal(created.length, 2);
assert.equal(created.every((mutation) => Object.keys(mutation).join(",") === "createIfNotExists"), true);
assert.equal(m3CreateMutations(documents, new Set([documents[0]?.draftId ?? ""])).length, 1);
assert.equal(
  m3CreateMutations(documents, new Set(documents.flatMap((document) => [document.publishedId]))).length,
  0,
);
assert.equal(isReservedSlug("request-a-quote"), false);
assert.equal(isReservedSlug("how-ordering-works"), false);
assert.equal(isReservedSlug("contact"), true);
assert.equal(isReservedSlug("shop"), true);
assert.equal(isReservedSlug("member"), true);
assert.equal(isReservedSlug("shop-static"), true);
assert.equal(isReservedSlug("__clerk"), true);

assert.equal(existsSync(path.join(appRoot, "app/api/contact/route.ts")), false);
assert.equal(existsSync(path.join(appRoot, "app/api/intake/route.ts")), true);
const serverSource = readFileSync(path.join(appRoot, "lib/intake-server.ts"), "utf8");
assert.equal(serverSource.includes("api.sendgrid.com"), false);

console.log("marketing intake checks ok");

function highlight(id: string, title: string): PublicHighlight {
  return {
    id,
    sku: "SKU",
    title,
    slug: id,
    imageUrl: null,
    imageAlt: title,
    publicPrice: 1,
    compareAtPrice: null,
    categorySlugs: [],
  };
}
