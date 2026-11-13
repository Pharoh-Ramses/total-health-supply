# Candidate: capability-authenticated SDK intake

## Problem and grounded flow

In the M3 checkout, `apps/marketing/app/api/contact/route.ts` synchronously emails; `components/contact/contact-form.tsx` mistakes provider acceptance for success. Replace both forms’ submission path with `/api/intake` → server-only `ConvexHttpClient` → authenticated `intake.record` mutation → durable receipt. That mutation atomically schedules notification. `packages/backend/convex/schema.ts` owns operational data; intake writes only new intake/quota records. No orders, reservations, prices, agreements, invoices, or payments change.

## Usage first

Both callers retain their submitted snapshot and key until storage is confirmed:

```ts
// Contact form; submit posts only to /api/intake and decodes IntakeResult.
await submit({ key: attempt.key, payload: {
  kind: "contact", reply: { name, email, phone }, subject, message,
}});

// Quote form; descriptions are requests, never catalog/price authority.
await submit({ key: attempt.key, payload: {
  kind: "quote", organization, reply: { name, email, phone },
  practiceContext, lines: [{ product: "Exam gloves", quantity: 12, unit: "box" }],
  message,
}});
```

## Shape and ownership

These sketches expand types inferred from one Convex-validator payload definition; normalization/bounds live beside it, per boundary-discipline:

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type RequestKey = Brand<string, "RequestKey">; // validated UUID
type Receipt = { id: Brand<string, "ReceiptId">; recordedAt: number };
type Reply = { name: string; email: string; phone?: string };
type Line = { product: string; quantity: number; unit: string };
type Lead =
  | { kind: "contact"; reply: Reply; subject?: string; message: string }
  | { kind: "quote"; organization: string; reply: Reply;
      practiceContext: string; lines: [Line, ...Line[]]; message?: string };
type Submission = { key: RequestKey; payload: Lead };
type IntakeResult =
  | { kind: "recorded"; receipt: Receipt }
  | { kind: "invalid"; fields: Record<string, string> }
  | { kind: "conflict" }
  | { kind: "unavailable"; certainty: "not-recorded" | "unknown" }
  | { kind: "rejected"; reason: "origin" | "abuse" | "capacity" };
type Notification =
  | { kind: "pending"; attempts: number; nextAt: number }
  | { kind: "sending"; attempt: number; leaseUntil: number }
  | { kind: "provider-accepted"; acceptedAt: number }
  | { kind: "failed"; reason: "configuration" | "rejected" | "exhausted" }
  | { kind: "unknown"; attempt: number };

// Form-owned browser adapter; no persistence/provider details exposed.
declare function submit(input: Submission): Promise<IntakeResult>;
// Marketing lib/intake.server.ts: credentials, deadline, SDK/error adaptation.
declare function record(input: unknown): Promise<IntakeResult>;
// Convex intake.ts public mutation: capability required before any DB access.
declare function recordAuthenticated(args: {
  capability: string; submission: Submission; abuseBucket: string;
}): Promise<IntakeResult>;
// Same domain's internal functions, inaccessible to anonymous SDK callers.
declare function notify(args: { id: Receipt["id"] }): Promise<void>;
declare function recover(args: { id: Receipt["id"] }): Promise<unknown>;
```

`convex/lib/intake.ts` owns validators/normalization; export only its safe contract as `@ths/backend/intake`. `convex/intake.ts` owns records, indexed `by_key`, notification transitions, and private recovery; schema imports its payload validator. The thin Next route owns HTTP policy. Regenerate `_generated/api.d.ts`; existing `./api` and `./dataModel` exports cannot expose the shared contract. This surface hides credentials, deduplication, and scheduling rather than exposing stages.

## Authentication and limits

Require matching high-entropy `INTAKE_SUBMIT_TOKEN` in marketing/backend server environments; validate capability before lookup, never persist/log/return it. Use a dedicated server-only intake URL, never implicitly the public catalog URL. Keep intake disabled pending separately authorized deployment. This authenticates an RPC capability, **not** Convex JWT identity. Installed SDK `setAuth` expects OIDC; `setAdminAuth` grants excessive authority. Neither is appropriate here.

Enforce streamed 32-KiB JSON cap, exact configured Origin allowlist (reject absent/null), honeypot, name/organization/context/product ≤200 characters, email ≤254, phone/unit ≤40, message ≤4000, ≤20 lines, finite positive quantities ≤1,000,000. Reject unknown fields. Backend revalidates; atomically enforce five new records/minute per expiring HMAC network bucket, 1000/day globally, and 100,000 retained records. Trust forwarded IP only from configured infrastructure; otherwise require that configuration. Replays bypass new-record quotas. No attachments or payload logs.

## Retry and failure semantics

Normalize deterministically; compare canonical payload alongside indexed key inside one transaction. Concurrent identical calls return the original receipt; changed content conflicts without overwrite. Insert plus scheduled action commit together. Session-stored key/fingerprint survives retry; edited normalized content gets a new key. Preserve unresolved snapshots, values, and key after timeout; never prescribe a fresh submission to resolve ambiguity.

Use the installed SDK’s per-client custom fetch with a whole-request four-second deadline; return controlled status within five seconds. Missing configuration/undeployed function yields 503; uncertain transport failure yields 503/unknown. Only a committed response yields 200/recorded. UI announces “Request recorded,” focuses errors, and preserves input on failure.

Notification uses bounded fetch and atomic claim. Retry explicit nonacceptance at most three times with backoff. Missing mail credentials remains privately recoverable. Timeout, expired sending lease, or crash around provider acceptance becomes unknown: no automatic resend. Acceptance never means delivery; no delivery claim without verified delivery evidence.

## Recovery, alternative, and verification

No public reads. Authorized deployment operators recover through dashboard/internal CLI lookup; WMS `require-wms-access.ts` is Next/Clerk-only and cannot authorize Convex. Operator retries reuse stored records; unknown notifications require reconciliation first. Ordinary staff recovery requires provisioning operator access or later adding a guarded WMS surface.

HTTP action/internal mutation offers cleaner bearer headers, but adds router/envelope parsing absent today; qualify it as preferable if secrets in RPC arguments violate policy. It does not solve staff auth or undeployed functions.

Start with `convex-test`/Vitest edge-runtime tests following `shipstationSync.test.ts`: unauthorized access, both variants, limits/quotas, concurrent/replayed/conflicting keys, atomic scheduling, crash/notification states, private recovery, unchanged commerce. Extend marketing’s `verify-contact-delivery.ts` with local SDK-fetch stubs for deadlines/missing functions/lost responses; verify form retry/accessibility locally. Run existing tests/typechecks/build. Frozen Bun dependencies and local-only Convex codegen are prerequisites; never target shared cloud. These checks prove no deployed persistence. Deployment, secret provisioning, and retention policy remain unresolved launch constraints.
