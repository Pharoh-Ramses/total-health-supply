import { v, type Infer } from "convex/values";

import { REVIEW_TURNAROUND } from "./licenses";
import { stateName } from "./members";

export const DEFAULT_STAFF_EMAIL = "customercare@totalhealth.supply";
export const DEFAULT_SHOP_URL = "https://shop.totalhealth.supply";

export const memberMailEventV = v.union(
  v.object({
    kind: v.literal("application_received"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    /** The state whose prescription access the applicant asked for. */
    rxState: v.optional(v.string()),
  }),
  v.object({
    kind: v.literal("application_staff_alert"),
    clientName: v.string(),
    applicantEmail: v.string(),
    contactName: v.optional(v.string()),
    licenseNumber: v.string(),
    licenseState: v.string(),
    city: v.string(),
    state: v.string(),
    resubmitted: v.optional(v.boolean()),
    /** Present when the applicant asked for Rx approval, with the prescriber's license. */
    rx: v.optional(v.object({ state: v.string(), licenseNumber: v.string(), practitioner: v.string(), document: v.boolean() })),
    /** Held states reopened on reapply alongside `rx`. */
    rxResumed: v.optional(v.array(v.string())),
  }),
  v.object({
    kind: v.literal("membership_approved"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    /** Current Rx approvals, which take effect with the membership. */
    rxApproved: v.optional(v.array(v.object({ state: v.string(), expiresOn: v.string() }))),
    /** States whose request the earlier decline closed, open again for review. */
    rxReopened: v.optional(v.array(v.string())),
  }),
  v.object({
    kind: v.literal("membership_declined"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    reason: v.optional(v.string()),
    /** States whose open Rx request closed with the membership. */
    rxClosed: v.optional(v.array(v.string())),
  }),
  v.object({
    kind: v.literal("pricing_ready"),
    to: v.string(),
    clientName: v.string(),
    skuCount: v.number(),
  }),
  v.object({
    kind: v.literal("join_approved"),
    to: v.string(),
    clientName: v.string(),
  }),
  v.object({
    kind: v.literal("rx_requested"),
    clientName: v.string(),
    applicantEmail: v.string(),
    contactName: v.optional(v.string()),
    state: v.string(),
    licenseNumber: v.string(),
    practitioner: v.string(),
    document: v.boolean(),
    /** The renewed license for a current approval, which stays in force meanwhile. */
    renewal: v.optional(v.boolean()),
  }),
  v.object({
    kind: v.literal("rx_renewal_received"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    state: v.string(),
    /** YYYY-MM-DD, when the current approval ends (or ended). */
    expiresOn: v.string(),
    /** False when the prior approval already expired while the renewal is in review. */
    stillCurrent: v.optional(v.boolean()),
    /** False while membership is still pending, so purchasing does not run yet. */
    membershipApproved: v.optional(v.boolean()),
  }),
  v.object({
    kind: v.literal("rx_renewal_verified"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    state: v.string(),
    /** YYYY-MM-DD, the renewed license's expiry. */
    expiresOn: v.string(),
    membershipApproved: v.boolean(),
  }),
  v.object({
    kind: v.literal("rx_renewal_declined"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    state: v.string(),
    reason: v.string(),
    /** YYYY-MM-DD, when the current approval ends (or ended). */
    expiresOn: v.string(),
    /** False when the prior approval had already expired. */
    stillCurrent: v.optional(v.boolean()),
    /** False while membership is still pending, so purchasing does not run yet. */
    membershipApproved: v.optional(v.boolean()),
  }),
  v.object({
    kind: v.literal("rx_approved"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    state: v.string(),
    /** YYYY-MM-DD. */
    expiresOn: v.string(),
    /** False while the membership waits: the license is verified, but nothing can be ordered yet. */
    membershipApproved: v.boolean(),
  }),
  v.object({
    kind: v.literal("rx_declined"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    state: v.string(),
    reason: v.string(),
  }),
  v.object({
    kind: v.literal("rx_revoked"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    state: v.string(),
    reason: v.string(),
  }),
  v.object({
    kind: v.literal("invoice_issued"),
    to: v.string(),
    contactName: v.optional(v.string()),
    clientName: v.optional(v.string()),
    orderId: v.id("storefrontOrders"),
    orderNumber: v.string(),
    invoiceNumber: v.string(),
    total: v.number(),
    paymentTerms: v.optional(v.object({ netDays: v.number(), dueDay: v.string() })),
    lines: v.array(v.object({ title: v.string(), sku: v.string(), quantity: v.number(), lineTotal: v.number() })),
  }),
);

export type MemberMailEvent = Infer<typeof memberMailEventV>;

export type MemberMailConfig = {
  staffEmail?: string;
  shopUrl?: string;
  /** BANK_TRANSFER_INSTRUCTIONS. Invoices say the details follow by email until the operator sets it. */
  bankTransfer?: string | null;
};

export const BANK_TRANSFER_PENDING =
  "We'll email you our bank account details for this transfer separately. Reply to this email if you need them sooner.";

function usd(amount: number): string {
  return amount.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export type BuiltMemberMail = {
  to: string;
  subject: string;
  text: string;
  replyTo?: { email: string; name?: string };
};

function greeting(contactName?: string): string {
  const name = contactName?.trim();
  return name ? `Hi ${name},` : "Hello,";
}

function normalizeUrl(shopUrl?: string): string {
  return (shopUrl?.trim() || DEFAULT_SHOP_URL).replace(/\/+$/, "");
}

function lines(parts: ReadonlyArray<string | null>): string {
  return parts.filter((line): line is string => line !== null).join("\n");
}

function listed(items: ReadonlyArray<string>): string {
  return items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

/** "2027-06-30" as "June 30, 2027". */
function longDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date)).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
}

export function buildMemberMail(
  event: MemberMailEvent,
  config: MemberMailConfig = {},
): BuiltMemberMail {
  const staffEmail = config.staffEmail?.trim() || DEFAULT_STAFF_EMAIL;
  const shopUrl = normalizeUrl(config.shopUrl);
  const statusUrl = `${shopUrl}/account/practice`;

  switch (event.kind) {
    case "application_received":
      return {
        to: event.to,
        subject: `We received your Total Health Supply application for ${event.clientName}`,
        text: lines([
          greeting(event.contactName),
          "",
          `We received your practice membership application for ${event.clientName}.`,
          `We'll review the license details and email you when your account is approved, ${REVIEW_TURNAROUND}.`,
          event.rxState
            ? `You also asked for prescription access. We verify your ${stateName(event.rxState)} license with the ${stateName(event.rxState)} board and email you when it is verified.`
            : null,
          "",
          `Check where your application stands anytime: ${statusUrl}`,
          "",
          `Questions? Reply to this email or contact ${staffEmail}.`,
          "",
          "Total Health Supply",
        ]),
      };

    case "application_staff_alert": {
      const contact = event.contactName?.trim();
      return {
        to: staffEmail,
        subject: event.resubmitted
          ? `Practice membership reapplied: ${event.clientName}`
          : `New practice membership application: ${event.clientName}`,
        text: lines([
          event.resubmitted
            ? "A declined practice updated its application and requested review."
            : "A new practice applied for membership.",
          "",
          `Practice: ${event.clientName}`,
          contact ? `Contact: ${contact}` : null,
          `Email: ${event.applicantEmail}`,
          `License: ${event.licenseNumber} (${event.licenseState})`,
          `Location: ${event.city}, ${event.state}`,
          event.rx
            ? `Rx approval: requested for license ${event.rx.licenseNumber} (${event.rx.state}), practitioner ${event.rx.practitioner}, ${event.rx.document ? "license document attached" : "no document attached"}`
            : event.rxResumed && event.rxResumed.length > 0
              ? `Rx approval: resumed for ${listed(event.rxResumed.map(stateName))}`
              : "Rx approval: not requested",
          event.rx && event.rxResumed && event.rxResumed.length > 0
            ? `Also resumed Rx requests: ${listed(event.rxResumed.map(stateName))}`
            : null,
          "",
          "Review pending applications in the WMS under Approvals & Pricing.",
        ]),
        replyTo: { email: event.applicantEmail, ...(contact ? { name: contact } : {}) },
      };
    }

    case "membership_approved": {
      const rx = event.rxApproved ?? [];
      const reopened = event.rxReopened ?? [];
      return {
        to: event.to,
        subject: `${event.clientName} is approved on Total Health Supply`,
        text: lines([
          greeting(event.contactName),
          "",
          `Your practice membership for ${event.clientName} is approved.`,
          rx.length > 0
            ? `You can also order prescription products for delivery to ${listed(rx.map(({ state }) => stateName(state)))}.`
            : null,
          ...rx.map(({ state, expiresOn }) => `Your ${stateName(state)} license is verified until ${longDay(expiresOn)}.`),
          reopened.length > 0
            ? `Your prescription access ${reopened.length === 1 ? "request" : "requests"} for ${listed(reopened.map(stateName))} ${reopened.length === 1 ? "is" : "are"} open again. We'll verify the license and email you, ${REVIEW_TURNAROUND}.`
            : null,
          `Sign in to view your account, negotiated pricing, and place orders: ${shopUrl}/account`,
          `Your membership status: ${statusUrl}`,
          "",
          "Total Health Supply",
        ]),
      };
    }

    case "membership_declined": {
      const reason = event.reason?.trim();
      const rx = (event.rxClosed ?? []).map(stateName);
      return {
        to: event.to,
        subject: `Update on your Total Health Supply application for ${event.clientName}`,
        text: lines([
          greeting(event.contactName),
          "",
          `We were unable to approve your practice membership application for ${event.clientName} at this time.`,
          reason ? "" : null,
          reason ? `Reason: ${reason}` : null,
          rx.length > 0 ? "" : null,
          rx.length === 1 ? `Your request for prescription access in ${rx[0]} is closed too. You can ask for it again when you reapply.` : null,
          rx.length > 1
            ? `Your requests for prescription access in ${listed(rx)} are closed too. You can ask for them again when you reapply.`
            : null,
          "",
          `Update your practice details to reapply at ${shopUrl}/welcome?edit=1, or contact customer care at ${staffEmail}.`,
          `Your membership status: ${statusUrl}`,
          "",
          "Total Health Supply",
        ]),
      };
    }

    case "pricing_ready": {
      const countLabel = `${event.skuCount} ${event.skuCount === 1 ? "product" : "products"}`;
      return {
        to: event.to,
        subject: `Your custom pricing is ready for ${event.clientName}`,
        text: lines([
          "Hello,",
          "",
          `Our team finished reviewing your pricing request for ${event.clientName} (${countLabel}).`,
          `Sign in to review your pricing and order: ${shopUrl}/account/products`,
          "",
          "Total Health Supply",
        ]),
      };
    }

    case "join_approved":
      return {
        to: event.to,
        subject: `You now have access to ${event.clientName} on Total Health Supply`,
        text: lines([
          "Hello,",
          "",
          `Your account has been linked to ${event.clientName} on Total Health Supply.`,
          `Sign in to view negotiated pricing and your practice's order history: ${shopUrl}/account`,
          "",
          "Total Health Supply",
        ]),
      };

    case "rx_requested": {
      const contact = event.contactName?.trim();
      return {
        to: staffEmail,
        subject: event.renewal
          ? `Rx license renewal sent: ${event.clientName} (${event.state})`
          : `Rx approval requested: ${event.clientName} (${event.state})`,
        text: lines([
          event.renewal
            ? "A client sent a renewed license for review."
            : "A client asked for Rx approval.",
          "",
          `Practice: ${event.clientName}`,
          contact ? `Contact: ${contact}` : null,
          `Email: ${event.applicantEmail}`,
          `License: ${event.licenseNumber} (${event.state})`,
          `Practitioner: ${event.practitioner}`,
          `Document: ${event.document ? "attached" : "none"}`,
          "",
          `Check the license with the state board, then verify or decline ${event.renewal ? "the renewal" : "it"} in the WMS under Approvals & Pricing, Rx requests.`,
        ]),
        replyTo: { email: event.applicantEmail, ...(contact ? { name: contact } : {}) },
      };
    }

    case "rx_renewal_received": {
      const state = stateName(event.state);
      const statusLine =
        event.stillCurrent === false
          ? event.membershipApproved === false
            ? `Your earlier ${state} license expired on ${longDay(event.expiresOn)}. Prescription access starts once your membership is approved and we verify this renewal.`
            : `Your earlier ${state} approval expired on ${longDay(event.expiresOn)}. Prescription access will resume once we verify this renewal.`
          : event.membershipApproved === false
            ? `Your ${state} license stays verified until ${longDay(event.expiresOn)}. Prescription access starts once your membership is approved.`
            : `Your prescription access for ${state} continues until ${longDay(event.expiresOn)} while we check it.`;
      return {
        to: event.to,
        subject: `We received your renewed ${state} license`,
        text: lines([
          greeting(event.contactName),
          "",
          `We received the renewed ${state} license for ${event.clientName}. We'll check it with the ${state} board, ${REVIEW_TURNAROUND}.`,
          statusLine,
          "",
          `Your membership status: ${statusUrl}#rx-${event.state}`,
          "",
          "Total Health Supply",
        ]),
      };
    }

    case "rx_renewal_verified": {
      const state = stateName(event.state);
      return {
        to: event.to,
        subject: `Your renewed ${state} license is verified`,
        text: lines([
          greeting(event.contactName),
          "",
          `We verified the renewed ${state} license for ${event.clientName}.`,
          event.membershipApproved
            ? `Prescription access for ${state} now lasts until ${longDay(event.expiresOn)}.`
            : `The verification lasts until ${longDay(event.expiresOn)}. You can order prescription products for delivery to ${state} once your membership is approved.`,
          "Send the next renewal from your membership page before then.",
          "",
          `Your membership status: ${statusUrl}#rx-${event.state}`,
          "",
          "Total Health Supply",
        ]),
      };
    }

    case "rx_renewal_declined": {
      const state = stateName(event.state);
      const followUp =
        event.stillCurrent === false
          ? event.membershipApproved === false
            ? `Your earlier ${state} license expired on ${longDay(event.expiresOn)}. Send a new license from your membership page — prescription access starts once your membership is approved and we verify it: ${statusUrl}#rx-${event.state}`
            : `Your ${state} approval expired on ${longDay(event.expiresOn)}. Send a new license from your membership page to restore prescription access: ${statusUrl}#rx-${event.state}`
          : event.membershipApproved === false
            ? `Your verified ${state} license still runs until ${longDay(event.expiresOn)}, and prescription access starts once your membership is approved. Send the renewed license again from your membership page: ${statusUrl}#rx-${event.state}`
            : `Your current approval continues until ${longDay(event.expiresOn)}. Send the renewed license again from your membership page: ${statusUrl}#rx-${event.state}`;
      return {
        to: event.to,
        subject: `Update on your renewed ${state} license`,
        text: lines([
          greeting(event.contactName),
          "",
          `We could not verify the renewed ${state} license you sent for ${event.clientName}.`,
          `Reason: ${event.reason}`,
          "",
          followUp,
          `Questions? Reply to this email or contact ${staffEmail}.`,
          "",
          "Total Health Supply",
        ]),
      };
    }

    case "rx_approved": {
      const state = stateName(event.state);
      return {
        to: event.to,
        subject: event.membershipApproved
          ? `Prescription access approved for ${event.clientName} in ${state}`
          : `Your ${state} license is verified for ${event.clientName}`,
        text: lines([
          greeting(event.contactName),
          "",
          event.membershipApproved
            ? `We verified your ${state} license, and ${event.clientName} can now order prescription products for delivery to ${state}.`
            : `Your ${state} license is verified. You can order prescription products for delivery to ${state} once your membership is approved.`,
          `${event.membershipApproved ? "Prescription access" : "The verification"} lasts until your license expires on ${longDay(event.expiresOn)}. Send your renewed license from your membership page before then to keep ordering prescription products.`,
          "",
          `Your membership status: ${statusUrl}`,
          "",
          "Total Health Supply",
        ]),
      };
    }

    case "rx_declined":
    case "rx_revoked": {
      const state = stateName(event.state);
      return {
        to: event.to,
        subject:
          event.kind === "rx_declined"
            ? `Update on prescription access for ${event.clientName}`
            : `Prescription access ended for ${event.clientName} in ${state}`,
        text: lines([
          greeting(event.contactName),
          "",
          event.kind === "rx_declined"
            ? `We could not approve prescription access for ${event.clientName} in ${state}.`
            : `Prescription access for ${event.clientName} in ${state} has ended.`,
          `Reason: ${event.reason}`,
          "",
          `You can send a corrected license from your membership page: ${statusUrl}`,
          `Questions? Reply to this email or contact ${staffEmail}.`,
          "",
          "Total Health Supply",
        ]),
      };
    }

    case "invoice_issued": {
      const terms = event.paymentTerms;
      return {
        to: event.to,
        subject: `Invoice ${event.invoiceNumber} for order ${event.orderNumber}`,
        text: lines([
          greeting(event.contactName),
          "",
          terms
            ? `Thank you for order ${event.orderNumber}${event.clientName ? ` for ${event.clientName}` : ""}. Your order is billed on Net ${terms.netDays} terms.`
            : `Thank you for order ${event.orderNumber}${event.clientName ? ` for ${event.clientName}` : ""}. It includes prescription products, so you pay by bank transfer instead of card.`,
          "",
          `Invoice ${event.invoiceNumber}`,
          ...event.lines.map((line) => `${line.quantity} x ${line.title} (${line.sku}): ${usd(line.lineTotal)}`),
          terms
            ? `Total due by ${longDay(terms.dueDay)} (Net ${terms.netDays}): ${usd(event.total)}`
            : `Total due on receipt: ${usd(event.total)}`,
          "",
          "How to pay",
          config.bankTransfer?.trim() || BANK_TRANSFER_PENDING,
          `Use ${event.invoiceNumber} as the payment reference.`,
          "",
          terms
            ? "Your order is being prepared for shipment now. We email you when it leaves."
            : "We ship your order as soon as the transfer arrives, and email you when it leaves.",
          `View or print your invoice: ${shopUrl}/account/orders/${event.orderId}/invoice`,
          "",
          `Questions? Reply to this email or contact ${staffEmail}.`,
          "",
          "Total Health Supply",
        ]),
      };
    }
  }
}
