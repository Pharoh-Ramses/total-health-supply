"use server";

import { revalidatePath } from "next/cache";
import { ConvexError } from "convex/values";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { api } from "@ths/backend/api";

import { accountClient } from "@/lib/commerce/account";

type QuoteInput = FunctionArgs<typeof api.recurring.quote>;
type CreateInput = FunctionArgs<typeof api.recurring.create>;
type PlanInput = FunctionArgs<typeof api.recurring.pause>;
type ResumeInput = FunctionArgs<typeof api.recurring.resume>;

export type RecurringResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

function failure(error: unknown): RecurringResult<never> {
  if (error instanceof ConvexError && error.data && typeof error.data === "object" && "message" in error.data && typeof error.data.message === "string") {
    return { ok: false, message: error.data.message };
  }
  return { ok: false, message: "We could not update your auto-reorder. Please try again." };
}

function validId(value: unknown) {
  return typeof value === "string" && /^[a-z0-9]{20,40}$/.test(value);
}

function validQuote(input: QuoteInput) {
  return input && Array.isArray(input.lines) && input.lines.length > 0 && input.lines.length <= 50 &&
    input.lines.every(line => line && validId(line.skuId) && Number.isSafeInteger(line.quantity) && line.quantity > 0) &&
    input.shipping && input.billing;
}

export async function quoteAutoReorder(input: QuoteInput): Promise<RecurringResult<FunctionReturnType<typeof api.recurring.quote>>> {
  if (!validQuote(input)) return { ok: false, message: "Choose products and positive whole quantities, and complete both addresses." };
  try {
    const client = await accountClient();
    const value = await client.query(api.recurring.quote, { lines: input.lines, shipping: input.shipping, billing: input.billing });
    return { ok: true, value };
  } catch (error) { return failure(error); }
}

export async function createAutoReorder(input: CreateInput): Promise<RecurringResult<FunctionReturnType<typeof api.recurring.create>>> {
  if (!validQuote(input) || input.consentAccepted !== true || !Number.isSafeInteger(input.maximumCents) || input.maximumCents <= 0 ||
    typeof input.name !== "string" || !input.name.trim() || input.name.length > 100 ||
    typeof input.cardId !== "string" || !input.cardId.startsWith("ccof:") ||
    typeof input.quoteFingerprint !== "string" || !input.quoteFingerprint ||
    typeof input.consentVersion !== "string" || !input.consentVersion ||
    !["weekly", "biweekly", "monthly"].includes(input.cadence) || !/^\d{4}-\d{2}-\d{2}$/.test(input.firstDate)) {
    return { ok: false, message: "Review the schedule and maximum charge, then authorize recurring purchases." };
  }
  try {
    const client = await accountClient();
    const value = await client.action(api.recurring.create, {
      name: input.name.trim(), lines: input.lines, cadence: input.cadence, firstDate: input.firstDate,
      shipping: input.shipping, billing: input.billing, cardId: input.cardId,
      quoteFingerprint: input.quoteFingerprint, maximumCents: input.maximumCents,
      consentVersion: input.consentVersion, consentAccepted: input.consentAccepted,
    });
    revalidatePath("/account/auto-reorders");
    return { ok: true, value };
  } catch (error) { return failure(error); }
}

export async function pauseAutoReorder(input: PlanInput): Promise<RecurringResult<FunctionReturnType<typeof api.recurring.pause>>> {
  if (!input || !validId(input.planId)) return { ok: false, message: "Choose an auto-reorder to pause." };
  try {
    const client = await accountClient();
    const value = await client.mutation(api.recurring.pause, { planId: input.planId });
    revalidatePath("/account/auto-reorders");
    return { ok: true, value };
  } catch (error) { return failure(error); }
}

export async function cancelAutoReorder(input: PlanInput): Promise<RecurringResult<FunctionReturnType<typeof api.recurring.cancel>>> {
  if (!input || !validId(input.planId)) return { ok: false, message: "Choose an auto-reorder to cancel." };
  try {
    const client = await accountClient();
    const value = await client.mutation(api.recurring.cancel, { planId: input.planId });
    revalidatePath("/account/auto-reorders");
    return { ok: true, value };
  } catch (error) { return failure(error); }
}

export async function resumeAutoReorder(input: ResumeInput): Promise<RecurringResult<FunctionReturnType<typeof api.recurring.resume>>> {
  if (!input || !validId(input.planId) || typeof input.reviewedQuoteFingerprint !== "string" || !input.reviewedQuoteFingerprint) {
    return { ok: false, message: "Review a current quote before resuming this auto-reorder." };
  }
  try {
    const client = await accountClient();
    const value = await client.action(api.recurring.resume, { planId: input.planId, reviewedQuoteFingerprint: input.reviewedQuoteFingerprint });
    revalidatePath("/account/auto-reorders");
    return { ok: true, value };
  } catch (error) { return failure(error); }
}
