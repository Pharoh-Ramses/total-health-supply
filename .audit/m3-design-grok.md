# Authenticated Convex HTTP intake

## Problem

`app/api/contact/route.ts` checks name, email, and message, then waits on SendGrid. Acceptance returns `{ok:true}` with no stored lead. `ContactForm` keeps typed values, turns every non-2xx into one string, and labels acceptance "Message sent". Convex has no lead table and no `getUserIdentity`. `payments.markPaid` is a public mutation. WMS uses Clerk via `requireWmsAccess`. `@ths/backend` exports `./api` and `./dataModel`. No deploy to `cheerful-crow-480`. Intake writes no order, stock, price, agreement, invoice, or payment.

## Flow

One browser `POST /api/intake` serves contact and quote. The route checks `Origin`, content type, and 8192 bytes, then `submitIntake` posts the canonical body to Convex site `POST /intake` with a server-only bearer and a four-second timeout. `convex/http.ts` checks the bearer, reparses, and runs `internal.intake.accept`. After commit it schedules `internal.intake.notify` and returns. The page says recorded. Provider 202 later means `accepted`. Staff call `requireWmsAccess()`, then the WMS server posts `POST /intake/receipt` with that bearer. Catalog reads stay on `ConvexHttpClient`.

## Usage

The form stores `attemptId` and the last digest. `rotateAttempt` keeps the id until the digest changes, then posts `{ attemptId, kind: "quote", fields, website }` to `/api/intake`. `recorded` and `replay` show `receiptId` and clear the form. Other outcomes keep the fields and id, focus the alert, and set a polite live region.

The route is `return submitIntake(raw, { rateKey })`. After `requireWmsAccess()`, WMS calls `readIntakeReceipt(receiptId)` or `readRecentIntake()`.

## Shape

`intakePayload.ts` defines the fields. Contact needs name, email, and message. Quote needs organization, reply name, reply email, one to twelve lines, and an optional message. Phone is optional. Commerce keys fail parsing. `accept` stores attempt id, digest, derived kind, canonical body, notice, optional provider status, time, and rate key. `by_attempt` is unique. `by_recorded` feeds the staff window of twenty headers.

Edges parse. The mutation trusts a reparse with a matching digest. A concurrent insert loses on the unique index, retries, and replays or conflicts. A changed body conflicts and does not patch. One `pending`→`sending` claim may call SendGrid. Repeats do not send. No provider key stores `unconfigured` and skips the schedule. Nothing is typed as delivered.

Callers see `parseIntake`, `rotateAttempt`, `submitIntake`, and the two readers. The bearer, canonical form, race, hourly cap, and post-commit mail stay behind that surface.

## Failure and retry

Missing site URL or secret, 401, or 404 is browser 503 and stores nothing. Bad input is 400. The ninth new row in an hour bucket is 429. Digest mismatch is 409. A lost response stays `unconfirmed` on the same attempt id, so a commit replays. Success is 200 with `pending` or `unconfigured` before mail. Secrets stay off `NEXT_PUBLIC_*`. No CORS allow-origin. Honeypot must be empty. No call to the shared deployment.

## Rejected alternative

A public `ConvexHttpClient` mutation loses. That client already reads `api.storefronts.featured` on the public URL used by identity-free commerce writes. A secret argument would land in generated `api`. The SDK cannot invoke `internalMutation`. A deploy key would cover every function. `t.mutation(internal.intake.accept)` stays inside convex-test. Delete `app/api/contact/route.ts` in the same change.

## Verification

`intake.test.ts` uses `convexTest`, the current module glob, and `t.fetch`: replay, conflict, overlapping accepts, rate cap, 401 with no insert, and `pending` before `finishAllScheduledFunctions`. Mocked notify maps 202 to `accepted` and a throw to `rejected`, once. The contact script expects 503 for a missing secret and for a closed port, with no SendGrid fetch. Point `route-smoke.ts` at `/api/intake`. The WMS reader reports unavailable without a secret, without Clerk or a socket. Gate on `bun run test` in `packages/backend` and `apps/marketing`. Export `@ths/backend/intake` for the pure module. `convex codegen` is local. A pass is in-process evidence.

## Open constraint

No Convex staff identity exists, and none is added. Recovery needs WMS Clerk plus an ingress secret the shared deployment does not hold. Until an authorized deploy, staff cannot read a live lead.

## Next step

Add the payload module, `intakeRequests`, internal accept/read/notify, and `convex/http.ts`, with convex-test and no deploy.

## Type sketch

```ts
type ContactIntake = {
  kind: "contact"; name: string; email: string; phone?: string; message: string;
};
type QuoteLine = { label: string; quantity: string; unit: string };
type QuoteIntake = {
  kind: "quote"; organization: string; name: string; email: string; phone?: string;
  lines: QuoteLine[]; message?: string;
};
type NormalizedIntake = ContactIntake | QuoteIntake;
type NoticeState = "pending" | "unconfigured" | "sending" | "accepted" | "rejected";
type IntakeAck =
  | { outcome: "recorded" | "replay"; receiptId: string; notice: "pending" | "unconfigured" }
  | { outcome: "conflict" | "limited" | "invalid" | "unavailable" | "unconfirmed" };
type IntakeHeader = {
  receiptId: string; kind: NormalizedIntake["kind"]; recordedAt: number;
  notice: NoticeState; label: string;
};
type StoredIntake = {
  receiptId: string; intake: NormalizedIntake; notice: NoticeState;
  providerStatus?: number; recordedAt: number;
};

export function parseIntake(raw: unknown):
  | { ok: true; intake: NormalizedIntake; canonical: string; digest: string }
  | { ok: false };
export function rotateAttempt(attemptId: string | null, previousDigest: string | null, digest: string): string;
export function submitIntake(raw: unknown, meta: { rateKey: string }): Promise<IntakeAck>;
export function readIntakeReceipt(receiptId: string): Promise<StoredIntake | null>;
export function readRecentIntake(): Promise<IntakeHeader[]>;

export const accept = internalMutation({
  args: {
    attemptId: v.string(), canonical: v.string(),
    rateKey: v.string(), providerConfigured: v.boolean(),
  },
  handler: async () => { throw new Error("not implemented"); },
});

// Modules: convex/intakePayload.ts, convex/intake.ts, convex/http.ts,
// schema.ts table only, apps/marketing/lib/submit-intake.ts,
// app/api/intake/route.ts, apps/wms/lib/read-intake-receipt.ts.
// Headers omit email and message. Quantity is a canonical decimal.
// Limits: name, organization, email, unit 120; label 200; message 2000;
// lines 12; quantity <= 1000000 with four places; phone 40.
```
