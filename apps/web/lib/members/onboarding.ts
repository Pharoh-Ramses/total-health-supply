import type { api } from "@ths/backend/api";
import { REVIEW_TURNAROUND } from "@ths/backend/licenses";
import type { FunctionReturnType } from "convex/server";

export type MemberStatus = FunctionReturnType<typeof api.members.status>;
export type Member = Extract<MemberStatus, { kind: "member" }>;
export type JoinRequested = Extract<MemberStatus, { kind: "join_requested" }>;

/** How soon we usually decide on an application or a license. Every screen that promises a turnaround says it this way. */
export const TURNAROUND = REVIEW_TURNAROUND;

export type WelcomeStep = "practice" | "products" | "pricing";

export const WELCOME_STEPS: ReadonlyArray<{ step: WelcomeStep; label: string; href: string }> = [
  { step: "practice", label: "Your practice", href: "/welcome" },
  { step: "products", label: "Saved products", href: "/welcome/products" },
  { step: "pricing", label: "Pricing", href: "/welcome/pricing" },
];

export type WelcomeRedirectOptions = {
  edit?: boolean;
  startNew?: boolean;
};

/**
 * Where a shopper on an onboarding step belongs instead, or null to stay.
 * Membership alone decides it, so no step needs a stored "done" flag.
 */
export function welcomeRedirect(
  step: WelcomeStep,
  status: MemberStatus,
  options: WelcomeRedirectOptions = { edit: false, startNew: false },
): string | null {
  if (status.kind === "none" || status.kind === "join_requested") {
    return step === "practice" ? null : "/welcome";
  }
  if (status.via !== "signup") return "/account";
  const editingPractice = step === "practice" && Boolean(options.edit) && status.signup !== null;
  if (status.client.membership === "approved" && !editingPractice) return "/account";
  if (step === "practice" && !editingPractice) return "/welcome/products";
  return null;
}

export const REFERRAL_SOURCES = [
  { value: "search", label: "Search engine" },
  { value: "social", label: "Social media" },
  { value: "colleague", label: "A colleague" },
  { value: "salesperson", label: "A THS salesperson" },
  { value: "event", label: "An event" },
  { value: "other", label: "Somewhere else" },
] as const;

export type ReferralSource = (typeof REFERRAL_SOURCES)[number]["value"];

export function referralKeepsDetail(source: ReferralSource | ""): source is "event" | "other" {
  return source === "event" || source === "other";
}

export function isReferralSource(value: string): value is ReferralSource {
  return REFERRAL_SOURCES.some((source) => source.value === value);
}

/** A refusal the backend raised as `ConvexError({ code, message, field? })`. */
export type Refusal = { code: string; message: string; field?: string };

export function readRefusal(error: unknown): Refusal | null {
  if (typeof error !== "object" || error === null || !("data" in error)) return null;
  const data = (error as { data: unknown }).data;
  if (typeof data !== "object" || data === null) return null;
  const { code, message, field } = data as Record<string, unknown>;
  if (typeof code !== "string") return null;
  return {
    code,
    message: typeof message === "string" ? message : "Something went wrong.",
    ...(typeof field === "string" ? { field } : {}),
  };
}
