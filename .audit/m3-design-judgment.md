# M3 intake judgment

Base: candidate B, authenticated Convex HTTP intake (`m3-design-grok.md`).

| Criterion | A | B |
| --- | --- | --- |
| Privacy and abuse | 1 | 2 |
| Retry safety | 2 | 1 |
| Recoverability and truthful status | 1 | 1 |
| Integration and verification | 2 | 2 |
| Simplicity | 1 | 2 |
| Total | 7 | 8 |

A puts the shared secret on public `intake.record`, so generated `api` would expose it. `payments.markPaid` is already public and identity-free. A defers staff recovery to the dashboard and adds a lease/backoff notifier. B keeps the bearer on a Convex HTTP action, calls `internal.intake.accept`, and reads PII only after `requireWmsAccess()` (Clerk `auth.protect` plus the WMS admin org). This repo has no `getUserIdentity` helper.

B's mechanism fails four checks. `.index("by_attempt")` does not reject duplicates. Scheduling after the mutation returns can persist a row and never notify. A thrown send is not provider `rejected`. The ack allows only `pending | unconfigured`, so a later replay cannot report the stored notice.

## Grafts from A

Leave A's public mutation, capability argument, leases, backoff, extra quotas, and branded IDs.

- Query `by_attempt` and insert only when empty, inside `accept`. OCC retries the overlapping writer. Matching digest returns the row and its current notice. A different digest conflicts and does not patch.
- On insert only, `ctx.scheduler.runAfter(0, internal.intake.notify, { id })` commits with the row. Replay does not schedule again.
- Provider non-success becomes `rejected`. Timeout, network error, or a crash around send becomes `unknown`, with no resend. `accepted` means provider success, not delivery.
- `recorded` and `replay` return the stored notice, including later `sending`, `accepted`, `rejected`, or `unknown`.
- Patch one bucket document in that mutation. Replays consume no slot. Store no raw client address.

## Contract

`convex/intakePayload.ts` is the only normalizer (`parseIntake` → canonical string and digest, or invalid). `convex/intake.ts` is the only persistence owner: internal `accept`, `notify`, `read`, `listRecent`. `convex/http.ts` checks the server bearer, parses, then calls those functions. Schema adds `intakeRequests` (`by_attempt`, `by_recorded`) and one bucket table. No public query returns PII.

`POST /api/intake` checks Origin, content type, 8192 bytes, and an empty honeypot, then calls the site with a server-only bearer and a four-second deadline. Delete `app/api/contact/route.ts` in that change. The form keeps `attemptId` until the digest changes, keeps values on failure, and shows recorded only for `recorded` or `replay`.

Limits: name, organization, email, unit 120; label 200; message 2000; phone 40; ≤12 lines; quantity a canonical decimal ≤1000000 with four places. Contact needs name, email, message. Quote needs organization, reply name, reply email, and 1–12 lines. Unknown commerce fields fail. Cap eight new rows per hour bucket.

Outcomes: `recorded`/`replay` 200 with `receiptId` and current notice; `invalid` 400; `conflict` 409; `limited` 429; `unavailable` 503 and nothing stored; `unconfirmed` when the response is lost or the deadline fires after send. Retry `unconfirmed` on the same attempt id.

`notify` sends only in the `pending`→`sending` patch. No provider key stores `unconfigured` and skips scheduling. 202 stores `accepted`. A provider error stores `rejected`. A timeout stores `unknown`.

WMS calls `requireWmsAccess()`, then the bearer read. The list is ≤20 headers and omits email and message. The full body is the single-receipt read. Add no Convex user-auth model. Writes touch only intake and bucket rows.

Launch dependencies only: do not deploy or run `convex dev` against `cheerful-crow-480`. Bearer and SendGrid stay unset until a later authorized deploy; missing mail config still persists `unconfigured`. `convex codegen` is local, not deploy proof. Prove with `convex-test`: replay, digest conflict, overlapping accepts, in-mutation cap, 401 writing nothing, schedule present before scheduled work, 202→`accepted`, timeout→`unknown`, replay after `accepted` without a second send, no public PII query, commerce rows unchanged. Marketing smoke: missing secret and closed port return 503 and do not call SendGrid. An anonymous local backend is optional and must name its target.
