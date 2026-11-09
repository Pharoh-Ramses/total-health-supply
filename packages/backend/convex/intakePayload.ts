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
const MESSAGE_LIMIT = 2_000;
const PHONE_LIMIT = 40;
const EMAIL_LIMIT = 254;
const LINE_LIMIT = 12;
const QUANTITY_LIMIT = 1_000_000;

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

const CONTACT_KEYS = new Set(["kind", "name", "email", "message", "phone", "subject"]);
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
]);
const LINE_KEYS = new Set(["label", "quantity", "unit"]);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+().\-\s]+$/;
const QUANTITY_PATTERN = /^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/;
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
};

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
};

export type NormalizedIntake = ContactIntake | QuoteIntake;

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
  kind: NormalizedIntake["kind"];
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
  const kind = raw.kind;
  if (kind === "contact") return parseContact(raw);
  if (kind === "quote") return parseQuote(raw);
  return { ok: false };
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

export function intakeLabel(intake: NormalizedIntake): string {
  if (intake.kind === "quote") return intake.organization;
  return intake.subject ?? "Contact request";
}

export function intakeStatusCopy(
  kind: NormalizedIntake["kind"],
  notice: NoticeState,
  receiptId: string,
): string {
  const request = kind === "quote" ? "Pricing request" : "Message";
  const tail =
    kind === "quote"
      ? " This is not an order, a reserved quantity, or an agreed price."
      : " This is not an order.";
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
): { subject: string; text: string } {
  if (intake.kind === "contact") {
    return {
      subject: `Contact request ${receiptId}`,
      text: [
        `Receipt: ${receiptId}`,
        `Name: ${intake.name}`,
        `Email: ${intake.email}`,
        intake.phone ? `Phone: ${intake.phone}` : null,
        intake.subject ? `Subject: ${intake.subject}` : null,
        "",
        intake.message,
        "",
        "Recorded by the marketing intake. This is not an order.",
      ]
        .filter((line): line is string => line !== null)
        .join("\n"),
    };
  }

  const lines = intake.lines
    .map((line) => `- ${line.label}: ${line.quantity} ${line.unit}`)
    .join("\n");
  return {
    subject: `Pricing request ${receiptId}`,
    text: [
      `Receipt: ${receiptId}`,
      `Organization: ${intake.organization}`,
      `Name: ${intake.name}`,
      `Email: ${intake.email}`,
      intake.phone ? `Phone: ${intake.phone}` : null,
      intake.practiceContext ? `Practice context: ${intake.practiceContext}` : null,
      intake.productContext ? `Product context: ${intake.productContext}` : null,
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
  if (!name || !email || !message || phone === null || subject === null) {
    return { ok: false };
  }
  const intake: ContactIntake = { kind: "contact", name, email, message };
  if (phone) intake.phone = phone;
  if (subject) intake.subject = subject;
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
  if (
    !organization ||
    !name ||
    !email ||
    !lines ||
    phone === null ||
    message === null ||
    practiceContext === null ||
    productContext === null
  ) {
    return { ok: false };
  }
  const intake: QuoteIntake = { kind: "quote", organization, name, email, lines };
  if (message) intake.message = message;
  if (phone) intake.phone = phone;
  if (practiceContext) intake.practiceContext = practiceContext;
  if (productContext) intake.productContext = productContext;
  return { ok: true, intake, canonical: canonicalIntake(intake) };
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

function optionalPhone(raw: unknown): string | null | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") return null;
  const phone = raw.trim();
  if (!phone || phone.length > PHONE_LIMIT || !PHONE_PATTERN.test(phone)) return null;
  return phone;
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
