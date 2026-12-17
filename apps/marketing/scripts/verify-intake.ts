import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { parseIntake } from "@ths/backend/intake";

import { ShopSearchForm } from "../components/shop-search-form";
import { ContactForm } from "../components/contact/contact-form";
import { IntakeStatus } from "../components/intake/intake-status";
import { IntakeAvailability } from "../components/intake/intake-availability";
import { QuoteForm } from "../components/intake/quote-form";
import { quotePrefill } from "../lib/quote-prefill";
import { isReservedSlug } from "../lib/cms/paths";
import { m3CreateMutations, m3SeedDocuments } from "../lib/cms/m3-pages";
import { defaultHomepageContent } from "../lib/content/homepage-defaults";
import {
  isUnreviewedExpiryTitle,
  orderCuratedHighlights,
  productReference,
  suppliesHeading,
} from "../lib/featured-supplies";
import type { PublicHighlight } from "../lib/highlights";
import { hasIntakeConfiguration, networkRateKey, submitIntake } from "../lib/intake-server";
import { ORDERING_STEPS } from "../lib/ordering";
import { postIntake } from "../lib/post-intake";
import { HOME_FAQS } from "../lib/seo/home-faqs";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const variant of ["header", "hero", "menu"] as const) {
  const markup = renderToStaticMarkup(createElement(ShopSearchForm, { variant }));
  assert.match(markup, /<button[^>]*type="submit"[^>]*>Search<\/button>/);
  assert.match(markup, /minLength="2"/i);
  assert.match(markup, /at least 2 characters/i);
  assert.match(markup, /name="q"/);
}
const contactMarkup = renderToStaticMarkup(createElement(ContactForm, {}));
assert.match(contactMarkup, /For a practice/);
assert.match(contactMarkup, /For myself or someone I care for/);
assert.match(contactMarkup, /value="b2b"/);
assert.match(contactMarkup, /value="b2c"/);
const selected = quotePrefill({
  sku: "  DUK 6412  ",
  name: "Gauze",
  quantity: "3",
  unit: "Box of 50",
  practice: ["Urgent care", "ignored"],
  price: "0.01",
});
assert.deepEqual(selected, {
  practiceContext: "Urgent care",
  line: { label: "DUK 6412 · Gauze", quantity: "3", unit: "Box of 50" },
});
const quoteMarkup = renderToStaticMarkup(createElement(QuoteForm, selected));
assert.match(quoteMarkup, /value="DUK 6412 · Gauze"/);
assert.match(quoteMarkup, /value="3"/);
assert.match(quoteMarkup, /value="Box of 50"/);
assert.deepEqual(quotePrefill({ product: "Exam gloves", quantity: "-1" }).line,
  { label: "Exam gloves", quantity: "", unit: "" });
assert.equal(quotePrefill({ quantity: "1" }).line, undefined);
assert.equal(quotePrefill({ sku: "AB", name: "n".repeat(300) }).line?.label.length, 200);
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
assert.ok(parseIntake({
  kind: "quote",
  name: contact.name,
  email: contact.email,
  organization: "Harbor Urgent Care",
  lines: [selected.line],
}).ok);

const configured = {
  INTAKE_ALLOWED_ORIGINS: origin,
  INTAKE_BEARER: bearer,
  INTAKE_SITE_URL: site,
  INTAKE_LOCAL_NETWORK_ID: "loopback-fixture",
  SENDGRID_API_KEY: "must-not-be-used-by-next",
};

const calls: string[] = [];

assert.equal(hasIntakeConfiguration({}), false);
assert.equal(hasIntakeConfiguration(configured), true);
assert.equal(hasIntakeConfiguration({ ...configured, INTAKE_SITE_URL: "https://example.convex.cloud" }), false);
assert.equal(hasIntakeConfiguration({ ...configured, INTAKE_BEARER: " " }), false);
assert.equal(hasIntakeConfiguration({ ...configured, INTAKE_LOCAL_NETWORK_ID: "" }), false);
assert.equal(hasIntakeConfiguration({
  ...configured,
  INTAKE_LOCAL_NETWORK_ID: "",
  INTAKE_TRUST_PROXY: "1",
}), true);
const priorIntakeOrigins = process.env.INTAKE_ALLOWED_ORIGINS;
try {
  delete process.env.INTAKE_ALLOWED_ORIGINS;
  const offline = renderToStaticMarkup(
    createElement(IntakeAvailability, { line: selected.line }, createElement(QuoteForm, selected)),
  );
  assert.match(offline, /DUK 6412 · Gauze · 3 Box of 50/);
  assert.match(offline, /temporarily unavailable/);
  assert.match(offline, /href="tel:/);
  assert.match(offline, /href="mailto:/);
  assert.doesNotMatch(offline, /<form/);
} finally {
  if (priorIntakeOrigins === undefined) delete process.env.INTAKE_ALLOWED_ORIGINS;
  else process.env.INTAKE_ALLOWED_ORIGINS = priorIntakeOrigins;
}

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
for (const notice of ["unconfigured", "rejected", "accepted", "unknown", "sending", "pending"]) {
  const result = await postIntake(contact, { attemptId: null, canonical: null }, "", async () =>
    Response.json({ outcome: "replay", receiptId: "jd7recorded", notice }),
  );
  assert.equal(result.ok, true);
  assert.match(result.message, /Reference jd7recorded/);
  assert.doesNotMatch(result.message, /configured|provider|message sent/i);
  if (notice === "unconfigured" || notice === "rejected") {
    assert.match(result.message, /could not notify/i);
  }
}
const unavailable = renderToStaticMarkup(
  createElement(IntakeStatus, { tone: "error", message: "Try again." }),
);
assert.match(unavailable, /href="tel:\+16574953625"/);
assert.match(unavailable, /href="mailto:customercare@totalhealth.supply"/);
assert.equal(saved.ok, true);
if (saved.ok) {
  assert.equal(saved.identity.attemptId, null);
  assert.equal(saved.message.includes("Message sent"), false);
  assert.match(saved.message, /recorded/i);
}

const routedContact = {
  ...contact,
  company: "Harbor Urgent Care",
  departments: ["b2b", "b2c"],
};
const parsedRoutedContact = parseIntake(routedContact);
assert.equal(parsedRoutedContact.ok, true);
if (!parsedRoutedContact.ok) throw new Error("routed contact should parse");
const routedContactServer = await submitIntake(
  jsonRequest({ attemptId, website: "", intake: routedContact }),
  {
    env: configured,
    fetchImpl: async (_input, init) => {
      const forwarded = JSON.parse(String(init?.body)) as Record<string, unknown>;
      assert.equal(forwarded.canonical, parsedRoutedContact.canonical);
      return new Response(
        JSON.stringify({ outcome: "recorded", receiptId: "jd7contact2", notice: "pending" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  },
);
assert.equal(routedContactServer.status, 200);
assert.equal(routedContactServer.body.outcome, "recorded");

const routedQuote = {
  kind: "quote",
  organization: "Pacific Clinic Group",
  name: "Grace Hopper",
  email: "Grace@Example.com",
  phone: "(800) 555-0199",
  practiceContext: "Urgent care",
  productContext: "Exam gloves",
  departments: ["b2b"],
  preferredContact: "phone",
  representative: "Jordan Lee",
  referralSource: "Colleague referral",
  lines: [{ label: "Nitrile exam gloves medium", quantity: "25", unit: "case" }],
  message: "Quarterly standing volume.",
};
const parsedRoutedQuote = parseIntake(routedQuote);
assert.equal(parsedRoutedQuote.ok, true);
if (!parsedRoutedQuote.ok) throw new Error("routed quote should parse");
const quoteServer = await submitIntake(
  jsonRequest({ attemptId, website: "", intake: routedQuote }),
  {
    env: configured,
    fetchImpl: async (_input, init) => {
      const forwarded = JSON.parse(String(init?.body)) as Record<string, unknown>;
      assert.equal(forwarded.canonical, parsedRoutedQuote.canonical);
      return new Response(
        JSON.stringify({ outcome: "recorded", receiptId: "jd7quote1", notice: "pending" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  },
);
assert.equal(quoteServer.status, 200);
assert.equal(quoteServer.body.outcome, "recorded");

const quoteClient = await postIntake(
  routedQuote,
  { attemptId: null, canonical: null },
  "",
  async (_input, init) => {
    const sentBody = JSON.parse(String(init?.body)) as { intake: Record<string, unknown> };
    assert.deepEqual(sentBody.intake.departments, ["b2b"]);
    assert.equal(sentBody.intake.preferredContact, "phone");
    assert.equal(sentBody.intake.representative, "Jordan Lee");
    assert.equal(sentBody.intake.referralSource, "Colleague referral");
    return new Response(
      JSON.stringify({ outcome: "recorded", receiptId: "jd7quote1", notice: "pending" }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  },
);
assert.equal(quoteClient.ok, true);
if (quoteClient.ok) {
  assert.match(quoteClient.message, /Pricing request recorded/);
  assert.match(quoteClient.message, /jd7quote1/);
}

const individual = {
  kind: "individual",
  firstName: "Maya",
  lastName: "Lin",
  email: "Maya@Example.com",
  phone: "(949) 555-0142",
  paymentMethod: "insurance",
  message: "Looking for continuous wound care dressings.",
};
const parsedIndividual = parseIntake(individual);
assert.equal(parsedIndividual.ok, true);
if (!parsedIndividual.ok) throw new Error("individual fixture should parse");

const individualHoneypot = await submitIntake(
  jsonRequest({ attemptId, website: "https://bot.example", intake: individual }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(individualHoneypot.status, 400);
assert.equal(individualHoneypot.body.outcome, "invalid");

const individualCommerce = await submitIntake(
  jsonRequest({ attemptId, website: "", intake: { ...individual, sku: "GLV-100" } }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(individualCommerce.status, 400);
assert.equal(individualCommerce.body.outcome, "invalid");

const individualBadPayment = await postIntake(
  { ...individual, paymentMethod: "wire_transfer" },
  { attemptId: null, canonical: null },
  "",
  unusedFetch,
);
assert.equal(individualBadPayment.ok, false);
if (!individualBadPayment.ok) assert.equal(individualBadPayment.outcome, "invalid");

const individualServer = await submitIntake(
  jsonRequest({ attemptId, website: "", intake: individual }),
  {
    env: configured,
    fetchImpl: async (_input, init) => {
      const forwarded = JSON.parse(String(init?.body)) as Record<string, unknown>;
      assert.equal(forwarded.canonical, parsedIndividual.canonical);
      return new Response(
        JSON.stringify({ outcome: "recorded", receiptId: "jd7indiv1", notice: "pending" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  },
);
assert.equal(individualServer.status, 200);
assert.equal(individualServer.body.outcome, "recorded");

const individualClient = await postIntake(
  individual,
  { attemptId: null, canonical: null },
  "",
  async () =>
    new Response(
      JSON.stringify({ outcome: "recorded", receiptId: "jd7indiv1", notice: "pending" }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
);
assert.equal(individualClient.ok, true);
if (individualClient.ok) {
  assert.equal(individualClient.identity.attemptId, null);
  assert.match(individualClient.message, /Individual inquiry recorded/);
  assert.match(individualClient.message, /not an order or insurance verification/);
}

const creditApplication = {
  kind: "credit_application",
  businessName: "Coastal Surgery Center LLC",
  businessType: "Ambulatory Surgery Center",
  legalForm: "llc",
  inBusinessSince: "2018",
  parentCompany: "Coastal Health Holdings",
  address: {
    street: "19722 MacArthur Blvd",
    suite: "Suite 110",
    city: "Irvine",
    state: "CA",
    postalCode: "92612",
  },
  applicantName: "Elena Rostova",
  applicantTitle: "Controller",
  email: "Elena@CoastalSurgery.example",
  phone: "(949) 555-0188",
  principalName: "David Kim",
  principalTitle: "Managing Partner",
  principalPhone: "(949) 555-0190",
  bankReference: {
    institutionName: "First Republic Commercial",
    cityState: "Irvine, CA",
    phone: "(949) 555-0111",
  },
  tradeReferences: [
    {
      companyName: "Medline Distribution",
      contactName: "Sam Patel",
      phone: "(800) 555-0123",
      accountSince: "2019",
      creditLimit: "$25,000",
    },
  ],
  requestedCreditLimit: "$15,000",
  notes: "Net-30 billing preferred.",
  termsAccepted: true,
};
const parsedCredit = parseIntake(creditApplication);
assert.equal(parsedCredit.ok, true);
if (!parsedCredit.ok) throw new Error("credit application fixture should parse");

const creditNoTermsClient = await postIntake(
  { ...creditApplication, termsAccepted: false },
  { attemptId: null, canonical: null },
  "",
  unusedFetch,
);
assert.equal(creditNoTermsClient.ok, false);
if (!creditNoTermsClient.ok) assert.equal(creditNoTermsClient.outcome, "invalid");

const { termsAccepted: _omittedTerms, ...creditMissingTerms } = creditApplication;
void _omittedTerms;
const creditMissingTermsServer = await submitIntake(
  jsonRequest({ attemptId, website: "", intake: creditMissingTerms }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(creditMissingTermsServer.status, 400);
assert.equal(creditMissingTermsServer.body.outcome, "invalid");

const creditHoneypot = await submitIntake(
  jsonRequest({ attemptId, website: "https://spam.example", intake: creditApplication }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(creditHoneypot.status, 400);
assert.equal(creditHoneypot.body.outcome, "invalid");

const creditCommerceRoot = await submitIntake(
  jsonRequest({ attemptId, website: "", intake: { ...creditApplication, invoice: "INV-1" } }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(creditCommerceRoot.status, 400);
assert.equal(creditCommerceRoot.body.outcome, "invalid");

const creditCommerceNested = await submitIntake(
  jsonRequest({
    attemptId,
    website: "",
    intake: {
      ...creditApplication,
      tradeReferences: [{ ...creditApplication.tradeReferences[0], total: "5000" }],
    },
  }),
  { env: configured, fetchImpl: unusedFetch },
);
assert.equal(creditCommerceNested.status, 400);
assert.equal(creditCommerceNested.body.outcome, "invalid");

const creditServer = await submitIntake(
  jsonRequest({ attemptId, website: "", intake: creditApplication }),
  {
    env: configured,
    fetchImpl: async (_input, init) => {
      const forwarded = JSON.parse(String(init?.body)) as Record<string, unknown>;
      assert.equal(forwarded.canonical, parsedCredit.canonical);
      return new Response(
        JSON.stringify({ outcome: "recorded", receiptId: "jd7credit1", notice: "pending" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  },
);
assert.equal(creditServer.status, 200);
assert.equal(creditServer.body.outcome, "recorded");

const creditClient = await postIntake(
  creditApplication,
  { attemptId: null, canonical: null },
  "",
  async () =>
    new Response(
      JSON.stringify({ outcome: "recorded", receiptId: "jd7credit1", notice: "pending" }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
);
assert.equal(creditClient.ok, true);
if (creditClient.ok) {
  assert.equal(creditClient.identity.attemptId, null);
  assert.match(creditClient.message, /Credit application recorded/);
  assert.match(creditClient.message, /not credit approval or an order/);
}

const attributedContact = {
  ...contact,
  sourcePath: "/urgent-care-solutions",
  campaign: "q2-clinic-promo",
};
const parsedAttributed = parseIntake(attributedContact);
assert.equal(parsedAttributed.ok, true);
if (!parsedAttributed.ok) throw new Error("attributed contact should parse");

const attributedServer = await submitIntake(
  jsonRequest({ attemptId, website: "", intake: attributedContact }),
  {
    env: configured,
    fetchImpl: async (_input, init) => {
      const forwarded = JSON.parse(String(init?.body)) as Record<string, unknown>;
      assert.equal(forwarded.canonical, parsedAttributed.canonical);
      return new Response(
        JSON.stringify({ outcome: "recorded", receiptId: "jd7attr1", notice: "pending" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  },
);
assert.equal(attributedServer.status, 200);
assert.equal(attributedServer.body.outcome, "recorded");

const attributedClient = await postIntake(
  attributedContact,
  { attemptId: null, canonical: null },
  "",
  async (_input, init) => {
    const sentBody = JSON.parse(String(init?.body)) as { intake: Record<string, unknown> };
    assert.equal(sentBody.intake.sourcePath, "/urgent-care-solutions");
    assert.equal(sentBody.intake.campaign, "q2-clinic-promo");
    return new Response(
      JSON.stringify({ outcome: "recorded", receiptId: "jd7attr1", notice: "pending" }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  },
);
assert.equal(attributedClient.ok, true);

for (const badPath of [
  "https://evil.example/contact",
  "//evil.example/contact",
  "/../admin",
  "contact",
  "/contact?next=evil",
]) {
  const rejectedClient = await postIntake(
    { ...contact, sourcePath: badPath },
    { attemptId: null, canonical: null },
    "",
    unusedFetch,
  );
  assert.equal(rejectedClient.ok, false, badPath);
  if (!rejectedClient.ok) assert.equal(rejectedClient.outcome, "invalid", badPath);

  const rejectedServer = await submitIntake(
    jsonRequest({ attemptId, website: "", intake: { ...contact, sourcePath: badPath } }),
    { env: configured, fetchImpl: unusedFetch },
  );
  assert.equal(rejectedServer.status, 400, badPath);
  assert.equal(rejectedServer.body.outcome, "invalid", badPath);
}

assert.equal(suppliesHeading("Best sellers this week"), "Featured supplies");
assert.equal(suppliesHeading("Most popular gloves"), "Featured supplies");
assert.equal(suppliesHeading("Clinic gloves"), "Clinic gloves");
assert.equal(isUnreviewedExpiryTitle("Nitrile gloves EXP 7-31-2025"), true);
assert.equal(isUnreviewedExpiryTitle("Nitrile exam gloves"), false);
const oldId = "k57bth1wg3aes653hsrszc6c098d1pwt";
assert.equal(productReference(oldId), "DUK 6412");
const moved = { ...highlight("new-id", "Gauze sponges"), sku: "DUK 6412" };
assert.deepEqual(orderCuratedHighlights([oldId, "DUK 6412"], [moved]).products, [moved]);
assert.deepEqual(orderCuratedHighlights([oldId], []).missing, [oldId]);
const curated = orderCuratedHighlights(
  ["missing", "held", "kept", "held"],
  [highlight("held", "Gloves EXP 7-31-2025"), highlight("kept", "Procedure masks")],
);
assert.deepEqual(curated.products.map((item) => item.id), ["kept"]);
assert.deepEqual(curated.missing, ["missing"]);
assert.deepEqual(curated.heldForReview, ["held"]);

const ordering = ORDERING_STEPS.map((step) => `${step.title} ${step.text}`).join(" ");
assert.match(ordering, /Payment clears first/);
assert.match(ordering, /approved Net 30/i);
assert.doesNotMatch(ordering, /do not ship an order before it is paid/);
assert.match(ordering, /warehouse/);
assert.match(ordering, /not a promise of immediate dispatch|does not mean the item is on the shelf/);
const stock = HOME_FAQS.find((item) => item.question.includes("stock"));
assert.match(stock?.answer ?? "", /Payment clears before we purchase or ship/);
assert.match(stock?.answer ?? "", /approved Net 30/i);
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
