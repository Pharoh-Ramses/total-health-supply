export const INTAKE_BODY_LIMIT = 8192;
export const INTAKE_HOURLY_LIMIT = 8;
export const INTAKE_CAPACITY = 100_000;
export const INTAKE_MAX_BUCKETS = 10_000;
export const INTAKE_RECENT_LIMIT = 20;
export const INTAKE_DEADLINE_MS = 4_000;

const NAME_LIMIT = 120;
const SUBJECT_LIMIT = 120;
const UNIT_LIMIT = 120;
const LABEL_LIMIT = 200;
const CONTEXT_LIMIT = 200;
const STREET_LIMIT = 200;
const STATE_LIMIT = 80;
const POSTAL_CODE_LIMIT = 20;
const SHORT_FIELD_LIMIT = 40;
const MESSAGE_LIMIT = 2_000;
const PHONE_LIMIT = 40;
const EMAIL_LIMIT = 254;
const LINE_LIMIT = 12;
const TRADE_REFERENCE_MIN = 1;
const TRADE_REFERENCE_MAX = 3;
const YEAR_MIN = 1800;
const YEAR_MAX = 2100;
const QUANTITY_LIMIT = 1_000_000;
const EXCERPT_LIMIT = 160;

export const INTAKE_KINDS = [
  "contact",
  "quote",
  "individual",
  "credit_application",
] as const;

export type IntakeKind = (typeof INTAKE_KINDS)[number];

export function isIntakeKind(value: unknown): value is IntakeKind {
  return typeof value === "string" && INTAKE_KINDS.some((kind) => kind === value);
}

export const INTAKE_DEPARTMENTS = ["b2b", "b2c"] as const;
export type IntakeDepartment = (typeof INTAKE_DEPARTMENTS)[number];

export const PREFERRED_CONTACT_METHODS = ["email", "phone"] as const;
export type PreferredContactMethod = (typeof PREFERRED_CONTACT_METHODS)[number];

export const INDIVIDUAL_PAYMENT_METHODS = ["self_pay", "insurance"] as const;
export type IndividualPaymentMethod = (typeof INDIVIDUAL_PAYMENT_METHODS)[number];

export const BUSINESS_LEGAL_FORMS = [
  "corporation",
  "llc",
  "partnership",
  "proprietorship",
] as const;
export type BusinessLegalForm = (typeof BUSINESS_LEGAL_FORMS)[number];

export type IntakeFormMeta = {
  kind: IntakeKind;
  label: string;
  singularLabel: string;
  shortBadge: string;
  route: string;
  description: string;
  receiptNoun: string;
  receiptDisclaimer: string;
  confirmationNext: string;
};

export const INTAKE_FORM_META: Record<IntakeKind, IntakeFormMeta> = {
  contact: {
    kind: "contact",
    label: "Contact",
    singularLabel: "Contact message",
    shortBadge: "Contact",
    route: "/contact",
    description: "General inquiries and support messages.",
    receiptNoun: "Message",
    receiptDisclaimer: " This is not an order.",
    confirmationNext:
      "Our team will review your message and follow up by email or phone.",
  },
  quote: {
    kind: "quote",
    label: "Quote Requests",
    singularLabel: "Pricing request",
    shortBadge: "Quote",
    route: "/request-a-quote",
    description: "Practice and volume pricing requests.",
    receiptNoun: "Pricing request",
    receiptDisclaimer: " This is not an order, a reserved quantity, or an agreed price.",
    confirmationNext:
      "Our sales team will review the items you requested and follow up with pricing details.",
  },
  individual: {
    kind: "individual",
    label: "Individual Inquiries",
    singularLabel: "Individual inquiry",
    shortBadge: "Individual",
    route: "/individual-supplies",
    description: "Direct-to-patient self-pay and insurance supply inquiries.",
    receiptNoun: "Individual inquiry",
    receiptDisclaimer: " This is not an order or insurance verification.",
    confirmationNext:
      "Our customer care team will review your inquiry and follow up with next steps.",
  },
  credit_application: {
    kind: "credit_application",
    label: "Credit Applications",
    singularLabel: "Credit application",
    shortBadge: "Credit app",
    route: "/credit-application",
    description: "Business credit account applications with bank and trade references.",
    receiptNoun: "Credit application",
    receiptDisclaimer: " This is not credit approval or an order.",
    confirmationNext:
      "Our credit team will review your application and references and follow up with next steps.",
  },
};

export const DEPARTMENT_LABELS: Record<IntakeDepartment, string> = {
  b2b: "B2B",
  b2c: "B2C",
};

export const PAYMENT_METHOD_LABELS: Record<IndividualPaymentMethod, string> = {
  self_pay: "Self Pay",
  insurance: "Insurance",
};

export const PREFERRED_CONTACT_LABELS: Record<PreferredContactMethod, string> = {
  email: "Email",
  phone: "Phone",
};

export const LEGAL_FORM_LABELS: Record<BusinessLegalForm, string> = {
  corporation: "Corporation",
  llc: "LLC",
  partnership: "Partnership",
  proprietorship: "Proprietorship",
};

const COMMERCE_KEYS = new Set([
  "advertisedPrice",
  "agreement",
  "available",
  "currency",
  "invoice",
  "onHand",
  "order",
  "orderId",
  "payment",
  "price",
  "quantityOnHand",
  "reserved",
  "retailPrice",
  "sku",
  "skuId",
  "stock",
  "total",
  "unitPrice",
  "wholesalePrice",
]);

const ATTRIBUTION_KEYS = ["sourcePath", "campaign"] as const;

const CONTACT_KEYS = new Set([
  "kind",
  "name",
  "email",
  "message",
  "phone",
  "subject",
  "company",
  "departments",
  ...ATTRIBUTION_KEYS,
]);
const QUOTE_KEYS = new Set([
  "kind",
  "organization",
  "name",
  "email",
  "phone",
  "message",
  "lines",
  "practiceContext",
  "productContext",
  "departments",
  "preferredContact",
  "representative",
  "referralSource",
  ...ATTRIBUTION_KEYS,
]);
const LINE_KEYS = new Set(["label", "quantity", "unit"]);
const INDIVIDUAL_KEYS = new Set([
  "kind",
  "firstName",
  "lastName",
  "email",
  "phone",
  "paymentMethod",
  "message",
  ...ATTRIBUTION_KEYS,
]);
const CREDIT_APPLICATION_KEYS = new Set([
  "kind",
  "businessName",
  "businessType",
  "legalForm",
  "inBusinessSince",
  "parentCompany",
  "address",
  "applicantName",
  "applicantTitle",
  "email",
  "phone",
  "principalName",
  "principalTitle",
  "principalPhone",
  "bankReference",
  "tradeReferences",
  "requestedCreditLimit",
  "notes",
  "termsAccepted",
  ...ATTRIBUTION_KEYS,
]);
const ADDRESS_KEYS = new Set(["street", "suite", "city", "state", "postalCode"]);
const BANK_REFERENCE_KEYS = new Set(["institutionName", "phone", "cityState"]);
const TRADE_REFERENCE_KEYS = new Set([
  "companyName",
  "contactName",
  "phone",
  "accountSince",
  "creditLimit",
]);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+().\-\s]+$/;
const QUANTITY_PATTERN = /^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/;
const YEAR_PATTERN = /^[12]\d{3}$/;
const SOURCE_PATH_PATTERN = /^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/;
const ATTEMPT_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RATE_KEY_PATTERN = /^[0-9a-f]{64}$/;

export const NOTICE_STATES = [
  "pending",
  "unconfigured",
  "sending",
  "accepted",
  "rejected",
  "unknown",
] as const;

export type NoticeState = (typeof NOTICE_STATES)[number];

export type IntakeAttribution = {
  sourcePath?: string;
  campaign?: string;
};

export type QuoteLine = {
  label: string;
  quantity: string;
  unit: string;
};

export type ContactIntake = {
  kind: "contact";
  name: string;
  email: string;
  message: string;
  phone?: string;
  subject?: string;
  company?: string;
  departments?: IntakeDepartment[];
} & IntakeAttribution;

export type QuoteIntake = {
  kind: "quote";
  organization: string;
  name: string;
  email: string;
  lines: QuoteLine[];
  message?: string;
  phone?: string;
  practiceContext?: string;
  productContext?: string;
  departments?: IntakeDepartment[];
  preferredContact?: PreferredContactMethod;
  representative?: string;
  referralSource?: string;
} & IntakeAttribution;

export type IndividualIntake = {
  kind: "individual";
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  paymentMethod: IndividualPaymentMethod;
  message?: string;
} & IntakeAttribution;

export type IntakeAddress = {
  street: string;
  suite?: string;
  city: string;
  state: string;
  postalCode: string;
};

export type CreditBankReference = {
  institutionName: string;
  phone?: string;
  cityState?: string;
};

export type CreditTradeReference = {
  companyName: string;
  contactName?: string;
  phone: string;
  accountSince?: string;
  creditLimit?: string;
};

export type CreditApplicationIntake = {
  kind: "credit_application";
  businessName: string;
  businessType: string;
  legalForm: BusinessLegalForm;
  inBusinessSince: string;
  parentCompany?: string;
  address: IntakeAddress;
  applicantName: string;
  applicantTitle: string;
  email: string;
  phone: string;
  principalName?: string;
  principalTitle?: string;
  principalPhone?: string;
  bankReference: CreditBankReference;
  tradeReferences: CreditTradeReference[];
  requestedCreditLimit?: string;
  notes?: string;
  termsAccepted: true;
} & IntakeAttribution;

export type NormalizedIntake =
  | ContactIntake
  | QuoteIntake
  | IndividualIntake
  | CreditApplicationIntake;

export type ParsedIntake = {
  ok: true;
  intake: NormalizedIntake;
  canonical: string;
};

export type RejectedIntake = {
  ok: false;
};

export type IntakeAck =
  | {
      outcome: "recorded" | "replay";
      receiptId: string;
      notice: NoticeState;
    }
  | {
      outcome: "conflict" | "limited" | "invalid" | "unavailable" | "unconfirmed";
    };

export function parseIntakeAck(raw: unknown): IntakeAck | null {
  if (!isRecord(raw)) return null;
  switch (raw.outcome) {
    case "recorded":
    case "replay": {
      if (typeof raw.receiptId !== "string" || !/^[a-z0-9]+$/.test(raw.receiptId)) return null;
      const notice = NOTICE_STATES.find((state) => state === raw.notice);
      return notice ? { outcome: raw.outcome, receiptId: raw.receiptId, notice } : null;
    }
    case "conflict":
    case "limited":
    case "invalid":
    case "unavailable":
    case "unconfirmed":
      return { outcome: raw.outcome };
    default:
      return null;
  }
}

export type IntakeHeader = {
  receiptId: string;
  kind: IntakeKind;
  recordedAt: number;
  notice: NoticeState;
  label: string;
};

export type StoredIntake = {
  receiptId: string;
  intake: NormalizedIntake;
  notice: NoticeState;
  providerStatus: number | null;
  recordedAt: number;
};

export function parseIntake(raw: unknown): ParsedIntake | RejectedIntake {
  if (!isRecord(raw)) return { ok: false };
  if (hasCommerceKey(raw)) return { ok: false };
  switch (raw.kind) {
    case "contact":
      return parseContact(raw);
    case "quote":
      return parseQuote(raw);
    case "individual":
      return parseIndividual(raw);
    case "credit_application":
      return parseCreditApplication(raw);
    default:
      return { ok: false };
  }
}

export function canonicalIntake(intake: NormalizedIntake): string {
  return JSON.stringify(intake);
}

export function parseAttemptId(raw: unknown): string | null {
  if (typeof raw !== "string" || !ATTEMPT_PATTERN.test(raw)) return null;
  return raw.toLowerCase();
}

export function parseRateKey(raw: unknown): string | null {
  if (typeof raw !== "string" || !RATE_KEY_PATTERN.test(raw)) return null;
  return raw;
}

export function rotateAttempt(
  attemptId: string | null,
  previousCanonical: string | null,
  canonical: string,
): string {
  if (
    attemptId &&
    parseAttemptId(attemptId) === attemptId &&
    previousCanonical === canonical
  ) {
    return attemptId;
  }
  return crypto.randomUUID();
}

export async function digestCanonical(canonical: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical),
  );
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function intakeContact(intake: NormalizedIntake): {
  name: string;
  email: string;
  phone?: string;
  organization?: string;
} {
  switch (intake.kind) {
    case "contact":
      return {
        name: intake.name,
        email: intake.email,
        ...(intake.phone ? { phone: intake.phone } : {}),
        ...(intake.company ? { organization: intake.company } : {}),
      };
    case "quote":
      return {
        name: intake.name,
        email: intake.email,
        ...(intake.phone ? { phone: intake.phone } : {}),
        organization: intake.organization,
      };
    case "individual":
      return {
        name: `${intake.firstName} ${intake.lastName}`,
        email: intake.email,
        phone: intake.phone,
      };
    case "credit_application":
      return {
        name: intake.applicantName,
        email: intake.email,
        phone: intake.phone,
        organization: intake.businessName,
      };
    default: {
      const unreachable: never = intake;
      return unreachable;
    }
  }
}

export function intakeLabel(intake: NormalizedIntake): string {
  switch (intake.kind) {
    case "contact":
      return intake.subject ?? intake.company ?? "Contact request";
    case "quote":
      return intake.organization;
    case "individual":
      return `${intake.firstName} ${intake.lastName}`;
    case "credit_application":
      return intake.businessName;
    default: {
      const unreachable: never = intake;
      return unreachable;
    }
  }
}

export function intakeStatusCopy(
  kind: IntakeKind,
  notice: NoticeState,
  receiptId: string,
): string {
  const { receiptNoun: request, receiptDisclaimer: tail } = INTAKE_FORM_META[kind];
  switch (notice) {
    case "pending":
      return `${request} recorded. Reference ${receiptId}. Email delivery has not been confirmed.${tail}`;
    case "unconfigured":
      return `${request} recorded. Reference ${receiptId}. Email delivery is not configured, so this was not sent.${tail}`;
    case "sending":
      return `${request} recorded. Reference ${receiptId}. Email delivery is still unconfirmed.${tail}`;
    case "accepted":
      return `${request} recorded. Reference ${receiptId}. The email provider accepted the message. That is not delivery.${tail}`;
    case "rejected":
      return `${request} recorded. Reference ${receiptId}. The email provider rejected the message.${tail}`;
    case "unknown":
      return `${request} recorded. Reference ${receiptId}. Email delivery is unconfirmed.${tail}`;
    default: {
      const unreachable: never = notice;
      return unreachable;
    }
  }
}

export function intakeFailureCopy(outcome: Exclude<IntakeAck["outcome"], "recorded" | "replay">): string {
  switch (outcome) {
    case "invalid":
      return "Check the form and try again. Nothing was saved.";
    case "conflict":
      return "These details do not match the earlier attempt. Restore the original details to retry, or change them to start a new request.";
    case "limited":
      return "We could not record another request right now. Your details are still in the form.";
    case "unavailable":
      return "Requests are temporarily unavailable. Your details are still in the form.";
    case "unconfirmed":
      return "We could not confirm whether the request was saved. Retry these same details.";
    default: {
      const unreachable: never = outcome;
      return unreachable;
    }
  }
}

export function intakeMail(
  intake: NormalizedIntake,
  receiptId: string,
  options?: { wmsUrl?: string },
): { subject: string; text: string } {
  const attributionLines = attributionMailLines(intake);
  const baseWmsUrl = options?.wmsUrl?.trim().replace(/\/+$/, "");
  const wmsLine = baseWmsUrl ? `Open in WMS: ${baseWmsUrl}/intake/${receiptId}` : null;
  switch (intake.kind) {
    case "contact":
      return {
        subject: `Contact request ${receiptId}`,
        text: [
          `Receipt: ${receiptId}`,
          wmsLine,
          `Name: ${intake.name}`,
          intake.company ? `Company: ${intake.company}` : null,
          `Email: ${intake.email}`,
          intake.phone ? `Phone: ${intake.phone}` : null,
          intake.departments ? `Departments: ${formatDepartments(intake.departments)}` : null,
          intake.subject ? `Subject: ${intake.subject}` : null,
          ...attributionLines,
          "",
          intake.message,
          "",
          "Recorded by the marketing intake. This is not an order.",
        ]
          .filter((line): line is string => line !== null)
          .join("\n"),
      };
    case "quote": {
      const lines = intake.lines
        .map((line) => `- ${line.label}: ${line.quantity} ${line.unit}`)
        .join("\n");
      return {
        subject: `Pricing request ${receiptId}`,
        text: [
          `Receipt: ${receiptId}`,
          wmsLine,
          `Organization: ${intake.organization}`,
          `Name: ${intake.name}`,
          `Email: ${intake.email}`,
          intake.phone ? `Phone: ${intake.phone}` : null,
          intake.preferredContact
            ? `Preferred contact: ${PREFERRED_CONTACT_LABELS[intake.preferredContact]}`
            : null,
          intake.departments ? `Departments: ${formatDepartments(intake.departments)}` : null,
          intake.representative ? `Representative: ${intake.representative}` : null,
          intake.referralSource ? `Referral source: ${intake.referralSource}` : null,
          intake.practiceContext ? `Practice context: ${intake.practiceContext}` : null,
          intake.productContext ? `Product context: ${intake.productContext}` : null,
          ...attributionLines,
          "",
          lines,
          intake.message ? `\n${intake.message}` : null,
          "",
          "Recorded by the marketing intake. This is not an order, a reserved quantity, or an agreed price.",
        ]
          .filter((line): line is string => line !== null)
          .join("\n"),
      };
    }
    case "individual":
      return {
        subject: `Individual inquiry ${receiptId}`,
        text: [
          `Receipt: ${receiptId}`,
          wmsLine,
          `Name: ${intake.firstName} ${intake.lastName}`,
          `Email: ${intake.email}`,
          `Phone: ${intake.phone}`,
          `Payment method: ${PAYMENT_METHOD_LABELS[intake.paymentMethod]}`,
          ...attributionLines,
          intake.message ? `\n${intake.message}` : null,
          "",
          "Recorded by the marketing intake. This is not an order or insurance verification.",
        ]
          .filter((line): line is string => line !== null)
          .join("\n"),
      };
    case "credit_application": {
      const addressParts = [
        intake.address.street,
        intake.address.suite ?? null,
        `${intake.address.city}, ${intake.address.state} ${intake.address.postalCode}`,
      ].filter((part): part is string => part !== null);
      const principalParts = [
        intake.principalName ?? null,
        intake.principalTitle ?? null,
        intake.principalPhone ?? null,
      ].filter((part): part is string => part !== null);
      const bankParts = [
        intake.bankReference.institutionName,
        intake.bankReference.cityState ?? null,
        intake.bankReference.phone ?? null,
      ].filter((part): part is string => part !== null);
      const tradeLines = intake.tradeReferences.map((reference, index) => {
        const parts = [
          reference.companyName,
          reference.contactName ? `Contact: ${reference.contactName}` : null,
          `Phone: ${reference.phone}`,
          reference.accountSince ? `Since: ${reference.accountSince}` : null,
          reference.creditLimit ? `Limit: ${reference.creditLimit}` : null,
        ].filter((part): part is string => part !== null);
        return `${index + 1}. ${parts.join(" | ")}`;
      });
      return {
        subject: `Credit application ${receiptId}`,
        text: [
          `Receipt: ${receiptId}`,
          wmsLine,
          `Business: ${intake.businessName}`,
          `Business type: ${intake.businessType}`,
          `Legal form: ${LEGAL_FORM_LABELS[intake.legalForm]}`,
          `In business since: ${intake.inBusinessSince}`,
          intake.parentCompany ? `Parent company: ${intake.parentCompany}` : null,
          `Address: ${addressParts.join(", ")}`,
          `Applicant: ${intake.applicantName} (${intake.applicantTitle})`,
          `Email: ${intake.email}`,
          `Phone: ${intake.phone}`,
          principalParts.length > 0 ? `Principal: ${principalParts.join(" | ")}` : null,
          intake.requestedCreditLimit
            ? `Requested credit limit: ${intake.requestedCreditLimit}`
            : null,
          ...attributionLines,
          "",
          `Bank reference: ${bankParts.join(" | ")}`,
          "",
          "Trade references:",
          ...tradeLines,
          intake.notes ? `\nNotes:\n${intake.notes}` : null,
          "",
          "Credit terms accepted: Yes",
          "Recorded by the marketing intake. This is not credit approval or an order.",
        ]
          .filter((line): line is string => line !== null)
          .join("\n"),
      };
    }
    default: {
      const unreachable: never = intake;
      return unreachable;
    }
  }
}

const RECEIVED_AT_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Los_Angeles",
  timeZoneName: "short",
});

/**
 * Confirmation email sent to the submitter. Accepts no submitted text fields
 * so a public form can never echo arbitrary attacker-chosen content from THS.
 */
export function confirmationMail(
  kind: IntakeKind,
  receiptId: string,
  recordedAt: number,
): { subject: string; text: string } {
  const meta = INTAKE_FORM_META[kind];
  const lowerLabel = meta.singularLabel.toLowerCase();
  const receivedAt = RECEIVED_AT_FORMAT.format(new Date(recordedAt));
  return {
    subject: `We received your ${lowerLabel}`,
    text: [
      `We received your ${lowerLabel} on ${receivedAt}.`,
      `Reference: ${receiptId}`,
      "",
      meta.confirmationNext,
      meta.receiptDisclaimer.trim(),
      "",
      "Reply to this email to reach our team.",
      "",
      "Total Health Supply",
    ].join("\n"),
  };
}

export function intakeSummary(intake: NormalizedIntake): {
  highlights: string[];
  excerpt: string | null;
} {
  switch (intake.kind) {
    case "contact": {
      const label = intakeLabel(intake);
      const highlights: string[] = [
        ...(intake.departments?.map((dept) => DEPARTMENT_LABELS[dept]) ?? []),
      ];
      if (intake.company && intake.company !== label) {
        highlights.push(intake.company);
      }
      return { highlights, excerpt: toExcerpt(intake.message) };
    }
    case "quote": {
      const highlights: string[] = [
        ...(intake.departments?.map((dept) => DEPARTMENT_LABELS[dept]) ?? []),
      ];
      if (intake.preferredContact) {
        highlights.push(`Prefer ${PREFERRED_CONTACT_LABELS[intake.preferredContact]}`);
      }
      const lineCount = intake.lines.length;
      highlights.push(`${lineCount} ${lineCount === 1 ? "line" : "lines"}`);
      if (intake.practiceContext) highlights.push(intake.practiceContext);
      if (intake.productContext) highlights.push(intake.productContext);
      const firstLine = intake.lines[0];
      const fallback = firstLine
        ? `${firstLine.label}: ${firstLine.quantity} ${firstLine.unit}`
        : undefined;
      return { highlights, excerpt: toExcerpt(intake.message ?? fallback) };
    }
    case "individual":
      return {
        highlights: [PAYMENT_METHOD_LABELS[intake.paymentMethod]],
        excerpt: toExcerpt(intake.message),
      };
    case "credit_application": {
      const tradeCount = intake.tradeReferences.length;
      const highlights: string[] = [
        LEGAL_FORM_LABELS[intake.legalForm],
        `Est. ${intake.inBusinessSince}`,
        `${intake.address.city}, ${intake.address.state}`,
        `${tradeCount} ${tradeCount === 1 ? "trade ref" : "trade refs"}`,
      ];
      if (intake.requestedCreditLimit) {
        highlights.push(intake.requestedCreditLimit);
      }
      return {
        highlights,
        excerpt: toExcerpt(intake.notes ?? intake.businessType),
      };
    }
    default: {
      const unreachable: never = intake;
      return unreachable;
    }
  }
}

export function canonicalQuantity(input: string): string | null {
  const trimmed = input.trim();
  if (!QUANTITY_PATTERN.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0 || value > QUANTITY_LIMIT) return null;
  const [whole, fraction] = trimmed.split(".");
  if (!fraction) return whole;
  const trimmedFraction = fraction.replace(/0+$/, "");
  return trimmedFraction ? `${whole}.${trimmedFraction}` : whole;
}

function parseContact(raw: Record<string, unknown>): ParsedIntake | RejectedIntake {
  if (!allowedKeys(raw, CONTACT_KEYS)) return { ok: false };
  const name = requiredText(raw.name, NAME_LIMIT);
  const email = requiredEmail(raw.email);
  const message = requiredText(raw.message, MESSAGE_LIMIT, true);
  const phone = optionalPhone(raw.phone);
  const subject = optionalText(raw.subject, SUBJECT_LIMIT);
  const company = optionalText(raw.company, NAME_LIMIT);
  const departments = optionalDepartments(raw.departments);
  const attribution = parseAttribution(raw);
  if (
    !name ||
    !email ||
    !message ||
    phone === null ||
    subject === null ||
    company === null ||
    departments === null ||
    !attribution
  ) {
    return { ok: false };
  }
  const intake: ContactIntake = {
    kind: "contact",
    name,
    email,
    message,
    ...(phone ? { phone } : {}),
    ...(subject ? { subject } : {}),
    ...(company ? { company } : {}),
    ...(departments ? { departments } : {}),
    ...attribution,
  };
  return { ok: true, intake, canonical: canonicalIntake(intake) };
}

function parseQuote(raw: Record<string, unknown>): ParsedIntake | RejectedIntake {
  if (!allowedKeys(raw, QUOTE_KEYS)) return { ok: false };
  const organization = requiredText(raw.organization, NAME_LIMIT);
  const name = requiredText(raw.name, NAME_LIMIT);
  const email = requiredEmail(raw.email);
  const phone = optionalPhone(raw.phone);
  const message = optionalText(raw.message, MESSAGE_LIMIT, true);
  const practiceContext = optionalText(raw.practiceContext, CONTEXT_LIMIT);
  const productContext = optionalText(raw.productContext, CONTEXT_LIMIT);
  const lines = parseLines(raw.lines);
  const departments = optionalDepartments(raw.departments);
  const preferredContact = optionalEnum(raw.preferredContact, PREFERRED_CONTACT_METHODS);
  const representative = optionalText(raw.representative, NAME_LIMIT);
  const referralSource = optionalText(raw.referralSource, NAME_LIMIT);
  const attribution = parseAttribution(raw);
  if (
    !organization ||
    !name ||
    !email ||
    !lines ||
    phone === null ||
    message === null ||
    practiceContext === null ||
    productContext === null ||
    departments === null ||
    preferredContact === null ||
    representative === null ||
    referralSource === null ||
    !attribution
  ) {
    return { ok: false };
  }
  const intake: QuoteIntake = {
    kind: "quote",
    organization,
    name,
    email,
    lines,
    ...(message ? { message } : {}),
    ...(phone ? { phone } : {}),
    ...(practiceContext ? { practiceContext } : {}),
    ...(productContext ? { productContext } : {}),
    ...(departments ? { departments } : {}),
    ...(preferredContact ? { preferredContact } : {}),
    ...(representative ? { representative } : {}),
    ...(referralSource ? { referralSource } : {}),
    ...attribution,
  };
  return { ok: true, intake, canonical: canonicalIntake(intake) };
}

function parseIndividual(raw: Record<string, unknown>): ParsedIntake | RejectedIntake {
  if (!allowedKeys(raw, INDIVIDUAL_KEYS)) return { ok: false };
  const firstName = requiredText(raw.firstName, NAME_LIMIT);
  const lastName = requiredText(raw.lastName, NAME_LIMIT);
  const email = requiredEmail(raw.email);
  const phone = requiredPhone(raw.phone);
  const paymentMethod = requiredEnum(raw.paymentMethod, INDIVIDUAL_PAYMENT_METHODS);
  const message = optionalText(raw.message, MESSAGE_LIMIT, true);
  const attribution = parseAttribution(raw);
  if (
    !firstName ||
    !lastName ||
    !email ||
    !phone ||
    !paymentMethod ||
    message === null ||
    !attribution
  ) {
    return { ok: false };
  }
  const intake: IndividualIntake = {
    kind: "individual",
    firstName,
    lastName,
    email,
    phone,
    paymentMethod,
    ...(message ? { message } : {}),
    ...attribution,
  };
  return { ok: true, intake, canonical: canonicalIntake(intake) };
}

function parseCreditApplication(raw: Record<string, unknown>): ParsedIntake | RejectedIntake {
  if (!allowedKeys(raw, CREDIT_APPLICATION_KEYS)) return { ok: false };
  if (raw.termsAccepted !== true) return { ok: false };
  const businessName = requiredText(raw.businessName, NAME_LIMIT);
  const businessType = requiredText(raw.businessType, NAME_LIMIT);
  const legalForm = requiredEnum(raw.legalForm, BUSINESS_LEGAL_FORMS);
  const inBusinessSince = requiredYear(raw.inBusinessSince);
  const parentCompany = optionalText(raw.parentCompany, NAME_LIMIT);
  const address = parseAddress(raw.address);
  const applicantName = requiredText(raw.applicantName, NAME_LIMIT);
  const applicantTitle = requiredText(raw.applicantTitle, NAME_LIMIT);
  const email = requiredEmail(raw.email);
  const phone = requiredPhone(raw.phone);
  const principalName = optionalText(raw.principalName, NAME_LIMIT);
  const principalTitle = optionalText(raw.principalTitle, NAME_LIMIT);
  const principalPhone = optionalPhone(raw.principalPhone);
  const bankReference = parseBankReference(raw.bankReference);
  const tradeReferences = parseTradeReferences(raw.tradeReferences);
  const requestedCreditLimit = optionalText(raw.requestedCreditLimit, SHORT_FIELD_LIMIT);
  const notes = optionalText(raw.notes, MESSAGE_LIMIT, true);
  const attribution = parseAttribution(raw);
  if (
    !businessName ||
    !businessType ||
    !legalForm ||
    !inBusinessSince ||
    parentCompany === null ||
    !address ||
    !applicantName ||
    !applicantTitle ||
    !email ||
    !phone ||
    principalName === null ||
    principalTitle === null ||
    principalPhone === null ||
    !bankReference ||
    !tradeReferences ||
    requestedCreditLimit === null ||
    notes === null ||
    !attribution
  ) {
    return { ok: false };
  }
  const intake: CreditApplicationIntake = {
    kind: "credit_application",
    businessName,
    businessType,
    legalForm,
    inBusinessSince,
    ...(parentCompany ? { parentCompany } : {}),
    address,
    applicantName,
    applicantTitle,
    email,
    phone,
    ...(principalName ? { principalName } : {}),
    ...(principalTitle ? { principalTitle } : {}),
    ...(principalPhone ? { principalPhone } : {}),
    bankReference,
    tradeReferences,
    ...(requestedCreditLimit ? { requestedCreditLimit } : {}),
    ...(notes ? { notes } : {}),
    termsAccepted: true,
    ...attribution,
  };
  return { ok: true, intake, canonical: canonicalIntake(intake) };
}

function parseAttribution(raw: Record<string, unknown>): IntakeAttribution | null {
  const sourcePath = optionalSourcePath(raw.sourcePath);
  const campaign = optionalText(raw.campaign, NAME_LIMIT);
  if (sourcePath === null || campaign === null) return null;
  return {
    ...(sourcePath ? { sourcePath } : {}),
    ...(campaign ? { campaign } : {}),
  };
}

function parseLines(raw: unknown): QuoteLine[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > LINE_LIMIT) return null;
  const lines: QuoteLine[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || hasCommerceKey(entry) || !allowedKeys(entry, LINE_KEYS)) {
      return null;
    }
    const label = requiredText(entry.label, LABEL_LIMIT);
    const unit = requiredText(entry.unit, UNIT_LIMIT);
    if (!label || !unit || typeof entry.quantity !== "string") return null;
    const quantity = canonicalQuantity(entry.quantity);
    if (!quantity) return null;
    lines.push({ label, quantity, unit });
  }
  return lines;
}

function parseAddress(raw: unknown): IntakeAddress | null {
  if (!isRecord(raw) || hasCommerceKey(raw) || !allowedKeys(raw, ADDRESS_KEYS)) return null;
  const street = requiredText(raw.street, STREET_LIMIT);
  const suite = optionalText(raw.suite, NAME_LIMIT);
  const city = requiredText(raw.city, NAME_LIMIT);
  const state = requiredText(raw.state, STATE_LIMIT);
  const postalCode = requiredText(raw.postalCode, POSTAL_CODE_LIMIT);
  if (!street || suite === null || !city || !state || !postalCode) return null;
  return {
    street,
    ...(suite ? { suite } : {}),
    city,
    state,
    postalCode,
  };
}

function parseBankReference(raw: unknown): CreditBankReference | null {
  if (!isRecord(raw) || hasCommerceKey(raw) || !allowedKeys(raw, BANK_REFERENCE_KEYS)) {
    return null;
  }
  const institutionName = requiredText(raw.institutionName, NAME_LIMIT);
  const phone = optionalPhone(raw.phone);
  const cityState = optionalText(raw.cityState, NAME_LIMIT);
  if (!institutionName || phone === null || cityState === null) return null;
  return {
    institutionName,
    ...(phone ? { phone } : {}),
    ...(cityState ? { cityState } : {}),
  };
}

function parseTradeReferences(raw: unknown): CreditTradeReference[] | null {
  if (
    !Array.isArray(raw) ||
    raw.length < TRADE_REFERENCE_MIN ||
    raw.length > TRADE_REFERENCE_MAX
  ) {
    return null;
  }
  const references: CreditTradeReference[] = [];
  for (const entry of raw) {
    if (
      !isRecord(entry) ||
      hasCommerceKey(entry) ||
      !allowedKeys(entry, TRADE_REFERENCE_KEYS)
    ) {
      return null;
    }
    const companyName = requiredText(entry.companyName, NAME_LIMIT);
    const contactName = optionalText(entry.contactName, NAME_LIMIT);
    const phone = requiredPhone(entry.phone);
    const accountSince = optionalText(entry.accountSince, SHORT_FIELD_LIMIT);
    const creditLimit = optionalText(entry.creditLimit, SHORT_FIELD_LIMIT);
    if (
      !companyName ||
      contactName === null ||
      !phone ||
      accountSince === null ||
      creditLimit === null
    ) {
      return null;
    }
    references.push({
      companyName,
      ...(contactName ? { contactName } : {}),
      phone,
      ...(accountSince ? { accountSince } : {}),
      ...(creditLimit ? { creditLimit } : {}),
    });
  }
  return references;
}

function optionalDepartments(raw: unknown): IntakeDepartment[] | null | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return null;
  const seen = new Set<IntakeDepartment>();
  for (const entry of raw) {
    const matched = requiredEnum(entry, INTAKE_DEPARTMENTS);
    if (!matched) return null;
    seen.add(matched);
  }
  if (seen.size === 0) return undefined;
  return INTAKE_DEPARTMENTS.filter((dept) => seen.has(dept));
}

function requiredEnum<const T extends readonly string[]>(
  raw: unknown,
  allowed: T,
): T[number] | null {
  if (typeof raw !== "string") return null;
  return allowed.find((value) => value === raw) ?? null;
}

function optionalEnum<const T extends readonly string[]>(
  raw: unknown,
  allowed: T,
): T[number] | null | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  return requiredEnum(raw, allowed);
}

function requiredYear(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const year = raw.trim();
  if (!YEAR_PATTERN.test(year)) return null;
  const value = Number(year);
  if (!Number.isInteger(value) || value < YEAR_MIN || value > YEAR_MAX) return null;
  return year;
}

function requiredEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length > EMAIL_LIMIT || !EMAIL_PATTERN.test(email)) return null;
  return email;
}

function requiredText(raw: unknown, max: number, multiline = false): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text || text.length > max || !safeText(text, multiline)) return null;
  return text;
}

function optionalText(
  raw: unknown,
  max: number,
  multiline = false,
): string | null | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  return requiredText(raw, max, multiline);
}

function requiredPhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const phone = raw.trim();
  if (!phone || phone.length > PHONE_LIMIT || !PHONE_PATTERN.test(phone)) return null;
  return phone;
}

function optionalPhone(raw: unknown): string | null | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  return requiredPhone(raw);
}

function optionalSourcePath(raw: unknown): string | null | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") return null;
  const path = raw.trim();
  if (
    !path ||
    path.length > CONTEXT_LIMIT ||
    !safeText(path, false) ||
    path.startsWith("//") ||
    path.includes("..") ||
    !SOURCE_PATH_PATTERN.test(path)
  ) {
    return null;
  }
  return path;
}

function attributionMailLines(intake: IntakeAttribution): string[] {
  const lines: string[] = [];
  if (intake.sourcePath) lines.push(`Source page: ${intake.sourcePath}`);
  if (intake.campaign) lines.push(`Campaign: ${intake.campaign}`);
  return lines;
}

function formatDepartments(departments: readonly IntakeDepartment[]): string {
  return departments.map((dept) => DEPARTMENT_LABELS[dept]).join(", ");
}

function toExcerpt(value: string | undefined): string | null {
  if (!value) return null;
  const collapsed = value.replace(/\s+/g, " ").trim();
  if (!collapsed) return null;
  if (collapsed.length <= EXCERPT_LIMIT) return collapsed;
  return `${collapsed.slice(0, EXCERPT_LIMIT - 1).trimEnd()}…`;
}

function safeText(value: string, multiline: boolean): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < 32 && char !== "\n" && char !== "\t") return false;
    if ((char === "\n" || char === "\t") && !multiline) return false;
  }
  return true;
}

function allowedKeys(raw: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(raw).every((key) => allowed.has(key));
}

function hasCommerceKey(raw: Record<string, unknown>): boolean {
  return Object.keys(raw).some((key) => COMMERCE_KEYS.has(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
