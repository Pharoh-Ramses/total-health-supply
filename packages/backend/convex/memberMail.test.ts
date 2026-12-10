import { convexTest } from "convex-test";
import { afterEach, expect, test } from "vitest";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { BANK_TRANSFER_PENDING, buildMemberMail, DEFAULT_SHOP_URL, DEFAULT_STAFF_EMAIL } from "./lib/memberMail";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

afterEach(() => {
  delete process.env.SENDGRID_API_KEY;
  delete process.env.CONTACT_EMAIL_TO;
  delete process.env.CONTACT_EMAIL_FROM;
  delete process.env.SHOP_URL;
});

test("prescription access mail says what was asked, links every shopper to the status page, and routes requests to staff", () => {
  const status = `${DEFAULT_SHOP_URL}/account/practice`;
  const received = buildMemberMail({ kind: "application_received", to: "ada@bright.example", clientName: "Bright", rxState: "TX" });
  expect(received.text).toContain("You also asked for prescription access");
  expect(received.text).toContain(status);

  const alert = buildMemberMail({
    kind: "application_staff_alert",
    clientName: "Bright",
    applicantEmail: "ada@bright.example",
    licenseNumber: "D-1",
    licenseState: "TX",
    city: "Austin",
    state: "TX",
    rx: { state: "OK", licenseNumber: "OK-77", practitioner: "Dr. Ada", document: true },
  });
  expect(alert.text).toContain("Rx approval: requested for license OK-77 (OK), practitioner Dr. Ada, license document attached");

  const requested = buildMemberMail({
    kind: "rx_requested",
    clientName: "Bright",
    applicantEmail: "ada@bright.example",
    state: "OK",
    licenseNumber: "O-7",
    practitioner: "Dr. Ada",
    document: false,
  });
  expect(requested.to).toBe(DEFAULT_STAFF_EMAIL);
  expect(requested.subject).toBe("Rx approval requested: Bright (OK)");
  expect(requested.replyTo).toEqual({ email: "ada@bright.example" });

  const approved = buildMemberMail({
    kind: "rx_approved",
    to: "ada@bright.example",
    clientName: "Bright",
    state: "TX",
    expiresOn: "2027-06-30",
    membershipApproved: true,
  });
  expect(approved.subject).toBe("Prescription access approved for Bright in Texas");
  expect(approved.text).toContain("Bright can now order prescription products for delivery to Texas.");
  expect(approved.text).toContain("June 30, 2027");
  expect(approved.text).toContain(status);
  for (const kind of ["rx_declined", "rx_revoked"] as const) {
    const closed = buildMemberMail({ kind, to: "ada@bright.example", clientName: "Bright", state: "TX", reason: "Not on the board" });
    expect(closed.text).toContain("Reason: Not on the board");
    expect(closed.text).toContain("in Texas");
    expect(closed.text).toContain(status);
  }
});

test("shopper mail never says a practice can order Rx before its membership is approved, and names states in full", () => {
  const verified = buildMemberMail({
    kind: "rx_approved",
    to: "ada@bright.example",
    clientName: "Bright",
    state: "TX",
    expiresOn: "2027-06-30",
    membershipApproved: false,
  });
  expect(verified.subject).toBe("Your Texas license is verified for Bright");
  expect(verified.text).toContain(
    "Your Texas license is verified. You can order prescription products for delivery to Texas once your membership is approved.",
  );
  expect(verified.text).not.toContain("can now order");

  const approved = buildMemberMail({
    kind: "membership_approved",
    to: "ada@bright.example",
    clientName: "Bright",
    rxApproved: [
      { state: "OK", expiresOn: "2027-01-03" },
      { state: "TX", expiresOn: "2027-06-30" },
    ],
  });
  expect(approved.text).toContain("You can also order prescription products for delivery to Oklahoma and Texas.");
  expect(approved.text).toContain("Your Texas license is verified until June 30, 2027.");
  expect(buildMemberMail({ kind: "membership_approved", to: "ada@bright.example", clientName: "Bright" }).text).not.toContain("prescription");

  const received = buildMemberMail({ kind: "application_received", to: "ada@bright.example", clientName: "Bright", rxState: "TX" });
  expect(received.text).toContain("We verify your Texas license with the Texas board");

  const declined = buildMemberMail({ kind: "membership_declined", to: "ada@bright.example", clientName: "Bright", rxClosed: ["TX"] });
  expect(declined.text).toContain("Your request for prescription access in Texas is closed too. You can ask for it again when you reapply.");
  const declinedTwo = buildMemberMail({ kind: "membership_declined", to: "ada@bright.example", clientName: "Bright", rxClosed: ["OK", "TX"] });
  expect(declinedTwo.text).toContain("Your requests for prescription access in Oklahoma and Texas are closed too.");

  const reopened = buildMemberMail({ kind: "membership_approved", to: "ada@bright.example", clientName: "Bright", rxReopened: ["CO"] });
  expect(reopened.text).toContain(
    "Your prescription access request for Colorado is open again. We'll verify the license and email you, usually within one business day.",
  );
});

test("renewal mail tells the practice its approval continues, and links to that state's row", () => {
  const row = `${DEFAULT_SHOP_URL}/account/practice#rx-TX`;
  const base = { to: "ada@bright.example", clientName: "Bright", state: "TX" };
  const received = buildMemberMail({ kind: "rx_renewal_received", ...base, expiresOn: "2026-12-31" });
  expect(received.subject).toBe("We received your renewed Texas license");
  expect(received.text).toContain("Your prescription access for Texas continues until December 31, 2026 while we check it.");
  expect(received.text).toContain(row);

  const verified = buildMemberMail({ kind: "rx_renewal_verified", ...base, expiresOn: "2028-06-30", membershipApproved: true });
  expect(verified.text).toContain("Prescription access for Texas now lasts until June 30, 2028.");

  const declined = buildMemberMail({ kind: "rx_renewal_declined", ...base, reason: "The scan is unreadable", expiresOn: "2026-12-31" });
  expect(declined.text).toContain("Reason: The scan is unreadable");
  expect(declined.text).toContain(`Your current approval continues until December 31, 2026. Send the renewed license again from your membership page: ${row}`);

  const alert = buildMemberMail({
    kind: "rx_requested",
    clientName: "Bright",
    applicantEmail: "ada@bright.example",
    state: "TX",
    licenseNumber: "D-1",
    practitioner: "Dr. Ada",
    document: true,
    renewal: true,
  });
  expect(alert).toMatchObject({ to: DEFAULT_STAFF_EMAIL, subject: "Rx license renewal sent: Bright (TX)" });
});

test("buildMemberMail produces expected copy and routing for every lifecycle event", () => {
  const received = buildMemberMail({
    kind: "application_received",
    to: "ada@bright.example",
    clientName: "Bright Smiles Dental",
    contactName: "Dr. Ada",
  });
  expect(received.to).toBe("ada@bright.example");
  expect(received.subject).toContain("Bright Smiles Dental");
  expect(received.text).toContain("Hi Dr. Ada,");
  expect(received.text).toContain(`${DEFAULT_SHOP_URL}/account`);

  const staffAlert = buildMemberMail(
    {
      kind: "application_staff_alert",
      clientName: "Bright Smiles Dental",
      applicantEmail: "ada@bright.example",
      contactName: "Dr. Ada",
      licenseNumber: "D-12345",
      licenseState: "TX",
      city: "Austin",
      state: "TX",
    },
    { staffEmail: "ops@totalhealth.supply" },
  );
  expect(staffAlert.to).toBe("ops@totalhealth.supply");
  expect(staffAlert.subject).toContain("New practice membership application");
  expect(staffAlert.text).toContain("D-12345 (TX)");
  expect(staffAlert.text).toContain("Austin, TX");
  expect(staffAlert.replyTo).toEqual({ email: "ada@bright.example", name: "Dr. Ada" });

  const resubmitAlert = buildMemberMail({
    kind: "application_staff_alert",
    clientName: "Bright Smiles Dental",
    applicantEmail: "ada@bright.example",
    licenseNumber: "D-12345",
    licenseState: "TX",
    city: "Austin",
    state: "TX",
    resubmitted: true,
  });
  expect(resubmitAlert.to).toBe(DEFAULT_STAFF_EMAIL);
  expect(resubmitAlert.subject).toContain("reapplied");

  const approved = buildMemberMail(
    {
      kind: "membership_approved",
      to: "ada@bright.example",
      clientName: "Bright Smiles Dental",
    },
    { shopUrl: "https://shop.example.com/" },
  );
  expect(approved.subject).toContain("approved");
  expect(approved.text).toContain("Hello,");
  expect(approved.text).toContain("https://shop.example.com/account");

  const declinedWithReason = buildMemberMail({
    kind: "membership_declined",
    to: "ada@bright.example",
    clientName: "Bright Smiles Dental",
    reason: "Expired TX license",
  });
  expect(declinedWithReason.text).toContain("Reason: Expired TX license");
  expect(declinedWithReason.text).toContain(`${DEFAULT_SHOP_URL}/welcome?edit=1`);

  const declinedNoReason = buildMemberMail({
    kind: "membership_declined",
    to: "ada@bright.example",
    clientName: "Bright Smiles Dental",
  });
  expect(declinedNoReason.text).not.toContain("Reason:");

  const pricingSingle = buildMemberMail({
    kind: "pricing_ready",
    to: "ada@bright.example",
    clientName: "Bright Smiles Dental",
    skuCount: 1,
  });
  expect(pricingSingle.text).toContain("1 product)");
  expect(pricingSingle.text).toContain(`${DEFAULT_SHOP_URL}/account/products`);

  const pricingPlural = buildMemberMail({
    kind: "pricing_ready",
    to: "ada@bright.example",
    clientName: "Bright Smiles Dental",
    skuCount: 3,
  });
  expect(pricingPlural.text).toContain("3 products)");

  const joinApproved = buildMemberMail({
    kind: "join_approved",
    to: "bob@bright.example",
    clientName: "Bright Smiles Dental",
  });
  expect(joinApproved.to).toBe("bob@bright.example");
  expect(joinApproved.subject).toContain("Bright Smiles Dental");
  expect(joinApproved.text).toContain(`${DEFAULT_SHOP_URL}/account`);
});

test("memberMail.send no-ops when unconfigured and handles SendGrid 202, non-202, and network errors", async () => {
  const t = convexTest(schema, modules);
  const event = {
    kind: "membership_approved" as const,
    to: "ada@bright.example",
    clientName: "Bright Smiles Dental",
  };

  let fetchCalls = 0;
  const payloads: Array<{ url: string; auth: string | null; body: unknown }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    fetchCalls += 1;
    const url = input instanceof Request ? input.url : String(input);
    const headers = new Headers(init?.headers);
    payloads.push({
      url,
      auth: headers.get("authorization"),
      body: JSON.parse(String(init?.body)),
    });
    if (fetchCalls === 1) return new Response("", { status: 202 });
    if (fetchCalls === 2) return new Response("bad request", { status: 400 });
    throw new Error("socket closed");
  };

  try {
    // Unconfigured: silent no-op, no fetch.
    expect(await t.action(internal.memberMail.send, { event })).toEqual({
      sent: false,
      reason: "unconfigured",
    });
    expect(fetchCalls).toBe(0);

    // Configured: 202 succeeds with SendGrid payload.
    process.env.SENDGRID_API_KEY = "sg-test-key";
    process.env.CONTACT_EMAIL_FROM = "care@totalhealth.supply";
    process.env.SHOP_URL = "https://shop.test";
    expect(await t.action(internal.memberMail.send, { event })).toEqual({
      sent: true,
      status: 202,
    });
    expect(payloads[0]).toMatchObject({
      url: "https://api.sendgrid.com/v3/mail/send",
      auth: "Bearer sg-test-key",
      body: {
        personalizations: [{ to: [{ email: "ada@bright.example" }] }],
        from: { email: "care@totalhealth.supply", name: "Total Health Supply" },
        subject: "Bright Smiles Dental is approved on Total Health Supply",
      },
    });

    // Non-202 returns rejected without throwing.
    expect(await t.action(internal.memberMail.send, { event })).toEqual({
      sent: false,
      reason: "rejected",
      status: 400,
    });

    // Network error returns error without throwing.
    expect(await t.action(internal.memberMail.send, { event })).toEqual({
      sent: false,
      reason: "error",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("renewal emails reflect expired prior approval when stillCurrent is false", () => {
  const received = buildMemberMail({
    kind: "rx_renewal_received",
    to: "ada@bright.example",
    clientName: "Bright Smiles Dental",
    state: "TX",
    expiresOn: "2026-12-01",
    stillCurrent: false,
  });
  expect(received.text).toContain("expired on December 1, 2026");
  expect(received.text).not.toContain("continues until");

  const declined = buildMemberMail({
    kind: "rx_renewal_declined",
    to: "ada@bright.example",
    clientName: "Bright Smiles Dental",
    state: "TX",
    reason: "Could not match license number",
    expiresOn: "2026-12-01",
    stillCurrent: false,
  });
  expect(declined.text).toContain("expired on December 1, 2026");
  expect(declined.text).not.toContain("continues until");

  const pendingReceived = buildMemberMail({
    kind: "rx_renewal_received",
    to: "ada@bright.example",
    clientName: "Bright Smiles Dental",
    state: "TX",
    expiresOn: "2027-12-31",
    stillCurrent: true,
    membershipApproved: false,
  });
  expect(pendingReceived.text).toContain("once your membership is approved");
  expect(pendingReceived.text).not.toContain("continues until");

  const pendingDeclined = buildMemberMail({
    kind: "rx_renewal_declined",
    to: "ada@bright.example",
    clientName: "Bright Smiles Dental",
    state: "TX",
    reason: "Could not match license number",
    expiresOn: "2027-12-31",
    stillCurrent: true,
    membershipApproved: false,
  });
  expect(pendingDeclined.text).toContain("once your membership is approved");
  expect(pendingDeclined.text).not.toContain("current approval continues");
});

test("an invoice email lists the lines and total, prints the bank transfer instructions, and says when the order ships", () => {
  const event = {
    kind: "invoice_issued" as const,
    to: "ada@bright.example",
    contactName: "Ada",
    clientName: "Bright Clinic",
    orderId: "order_1" as Id<"storefrontOrders">,
    orderNumber: "BT-1A2B3C4D",
    invoiceNumber: "INV-ABC234",
    total: 1254.7,
    lines: [
      { title: "Nitrile exam gloves", sku: "GLV-NIT-300", quantity: 2, lineTotal: 25.7 },
      { title: "Tirzepatide 10 mg", sku: "TIRZ-10", quantity: 1, lineTotal: 1229 },
    ],
  };
  const mail = buildMemberMail(event, { bankTransfer: "Bank: First Test Bank\nAccount: 000" });
  expect(mail).toMatchObject({ to: "ada@bright.example", subject: "Invoice INV-ABC234 for order BT-1A2B3C4D" });
  expect(mail.text).toContain("1 x Tirzepatide 10 mg (TIRZ-10): $1,229.00");
  expect(mail.text).toContain("Total due on receipt: $1,254.70");
  expect(mail.text).toContain("Bank: First Test Bank\nAccount: 000");
  expect(mail.text).toContain("Use INV-ABC234 as the payment reference.");
  expect(mail.text).toContain("as soon as the transfer arrives");
  expect(mail.text).toContain(`${DEFAULT_SHOP_URL}/account/orders/order_1/invoice`);
  expect(buildMemberMail(event).text).toContain(BANK_TRANSFER_PENDING);
});

test("a Net 30 invoice email states the due date and says the order is being prepared now", () => {
  const event = {
    kind: "invoice_issued" as const,
    to: "ada@bright.example",
    contactName: "Ada",
    clientName: "Bright Clinic",
    orderId: "order_2" as Id<"storefrontOrders">,
    orderNumber: "NT-9A8B7C6D",
    invoiceNumber: "INV-NET301",
    total: 54.7,
    paymentTerms: { netDays: 30, dueDay: "2027-01-04" },
    lines: [
      { title: "Nitrile exam gloves", sku: "GLV-NIT-300", quantity: 2, lineTotal: 25.7 },
    ],
  };
  const mail = buildMemberMail(event, { bankTransfer: "Bank: First Test Bank\nAccount: 000" });
  expect(mail.text).toContain("billed on Net 30 terms");
  expect(mail.text).toContain("Total due by January 4, 2027 (Net 30): $54.70");
  expect(mail.text).toContain("Your order is being prepared for shipment now.");
  expect(mail.text).not.toContain("due on receipt");
  expect(mail.text).not.toContain("as soon as the transfer arrives");
});
