import { v, type Infer } from "convex/values";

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
    /** Present when the applicant asked for Rx approval with the license above. */
    rx: v.optional(v.object({ practitioner: v.string(), document: v.boolean() })),
  }),
  v.object({
    kind: v.literal("membership_approved"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
  }),
  v.object({
    kind: v.literal("membership_declined"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    reason: v.optional(v.string()),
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
  }),
  v.object({
    kind: v.literal("rx_approved"),
    to: v.string(),
    clientName: v.string(),
    contactName: v.optional(v.string()),
    state: v.string(),
    /** YYYY-MM-DD. */
    expiresOn: v.string(),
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
);

export type MemberMailEvent = Infer<typeof memberMailEventV>;

export type MemberMailConfig = {
  staffEmail?: string;
  shopUrl?: string;
};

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
          "Our team reviews license details within one business day and will email you when your account is approved.",
          event.rxState
            ? `You also asked for prescription access. We verify your license with the ${event.rxState} state board and email you when it is approved.`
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
            ? `Rx approval: requested for ${event.licenseState}, practitioner ${event.rx.practitioner}, ${event.rx.document ? "license document attached" : "no document attached"}`
            : "Rx approval: not requested",
          "",
          "Review pending applications in the WMS Requests queue.",
        ]),
        replyTo: { email: event.applicantEmail, ...(contact ? { name: contact } : {}) },
      };
    }

    case "membership_approved":
      return {
        to: event.to,
        subject: `${event.clientName} is approved on Total Health Supply`,
        text: lines([
          greeting(event.contactName),
          "",
          `Your practice membership for ${event.clientName} is approved.`,
          `Sign in to view your account, negotiated pricing, and place orders: ${shopUrl}/account`,
          `Your membership status: ${statusUrl}`,
          "",
          "Total Health Supply",
        ]),
      };

    case "membership_declined": {
      const reason = event.reason?.trim();
      return {
        to: event.to,
        subject: `Update on your Total Health Supply application for ${event.clientName}`,
        text: lines([
          greeting(event.contactName),
          "",
          `We were unable to approve your practice membership application for ${event.clientName} at this time.`,
          reason ? "" : null,
          reason ? `Reason: ${reason}` : null,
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
        subject: `Rx approval requested: ${event.clientName} (${event.state})`,
        text: lines([
          "A client asked for Rx approval.",
          "",
          `Practice: ${event.clientName}`,
          contact ? `Contact: ${contact}` : null,
          `Email: ${event.applicantEmail}`,
          `License: ${event.licenseNumber} (${event.state})`,
          `Practitioner: ${event.practitioner}`,
          `Document: ${event.document ? "attached" : "none"}`,
          "",
          "Check the license with the state board, then verify or decline it in the WMS Requests queue under Rx requests.",
        ]),
        replyTo: { email: event.applicantEmail, ...(contact ? { name: contact } : {}) },
      };
    }

    case "rx_approved":
      return {
        to: event.to,
        subject: `Prescription access approved for ${event.clientName} in ${event.state}`,
        text: lines([
          greeting(event.contactName),
          "",
          `We verified your license, and ${event.clientName} now has prescription access for ${event.state}.`,
          `It lasts until your license expires on ${longDay(event.expiresOn)}. Send us the renewed license before then to keep ordering prescription products.`,
          "",
          `Your membership status: ${statusUrl}`,
          "",
          "Total Health Supply",
        ]),
      };

    case "rx_declined":
    case "rx_revoked":
      return {
        to: event.to,
        subject:
          event.kind === "rx_declined"
            ? `Update on prescription access for ${event.clientName}`
            : `Prescription access ended for ${event.clientName} in ${event.state}`,
        text: lines([
          greeting(event.contactName),
          "",
          event.kind === "rx_declined"
            ? `We could not approve prescription access for ${event.clientName} in ${event.state}.`
            : `Prescription access for ${event.clientName} in ${event.state} has ended.`,
          `Reason: ${event.reason}`,
          "",
          `You can send a corrected license from your membership page: ${statusUrl}`,
          `Questions? Reply to this email or contact ${staffEmail}.`,
          "",
          "Total Health Supply",
        ]),
      };
  }
}
