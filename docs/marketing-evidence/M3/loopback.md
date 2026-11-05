# M3 local intake loopback

This run used the worktree at `/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3` on `feat/marketing-m3`, HEAD `01598d2769c8de510fbb4937b20024124829b1a9` at the start of the run. Bun 1.3.14. The shared catalog deployment was not selected. No SendGrid credential was loaded. Port 3002 was not bound by this check and was not listening.

## Target

`packages/backend/.env.local` already existed and named an anonymous deployment. Inherited selector names cleared for every child process: none were set. `CONVEX_AGENT_MODE=anonymous`.

The selected deployment is `anonymous:anonymous-agent`. Cloud URL `http://127.0.0.1:3220`. HTTP actions URL `http://127.0.0.1:3221`. Env file keys: CONVEX_DEPLOYMENT, CONVEX_SITE_URL, CONVEX_URL. Convex function env names: INTAKE_BEARER. The fixture bearer and admin key are not recorded.

Marketing rebuilt and served http://127.0.0.1:3003. Commands, from the repo root, with those selectors unset:

```
/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3/node_modules/.bin/convex dev --once --skip-push --typecheck disable --codegen disable --tail-logs disable --local-cloud-port 3220 --local-site-port 3221
/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3/node_modules/.bin/convex dev --env-file packages/backend/.env.m3-local --typecheck disable --codegen disable --tail-logs disable --local-cloud-port 3220 --local-site-port 3221
/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3/node_modules/.bin/convex env --env-file packages/backend/.env.m3-local set INTAKE_BEARER --from-file <private-file>
/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3/node_modules/.bin/next start --hostname 127.0.0.1 --port 3003
/tmp/bun-1.3.14/bin/bun x tsx scripts/route-smoke.ts
/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3/node_modules/.bin/convex codegen --typecheck disable
```

The first command runs only when `.env.local` is absent. This recorded process reused `anonymous:anonymous-agent` after an earlier inspect in the same verification announced `Port 3220` and `No Convex account` and wrote only loopback URLs. Function push happened after that announcement. Later Convex dev and env commands pass the isolated env file. `env set` does not take the dev port flags. Codegen reads the anonymous `.env.local` because this CLI has no `--env-file` on `codegen`. Private CLI logs stayed in `/tmp/m3-loopback`. The recent-header count was 9 because earlier attempts in this same local database were kept.

## Results

| Check | HTTP | Body |
| --- | --- | --- |
| contact recorded | 200 | {"outcome":"recorded","receiptId":"k97769tmwh6cdqeb3qa4cfq7a98hn3at","notice":"unconfigured"} |
| contact replay | 200 | {"outcome":"replay","receiptId":"k97769tmwh6cdqeb3qa4cfq7a98hn3at","notice":"unconfigured"} |
| contact conflict | 409 | {"outcome":"conflict"} |
| private receipt | 200 | {"found":true} |
| quote recorded | 200 | {"outcome":"recorded","receiptId":"k97805mxa1wghcatmhfdjgmbz18hm0qc","notice":"unconfigured"} |
| concurrent contact | 200 | [{"status":200,"ack":{"outcome":"recorded","receiptId":"k978a150daxvmmew9eek0v3hch8hnrf3","notice":"unconfigured"}},{"status":200,"ack":{"outcome":"replay","receiptId":"k978a150daxvmmew9eek0v3hch8hnrf3","notice":"unconfigured"}}] |
| unauthorized 1 | 401 | {"outcome":"unavailable"} |
| unauthorized 2 | 401 | {"outcome":"unavailable"} |
| unauthorized 3 | 401 | {"outcome":"unavailable"} |
| unauthorized 4 | 401 | {"outcome":"unavailable"} |
| unauthorized 5 | 401 | {"outcome":"unavailable"} |
| recent headers | 200 | {"count":9} |
| missing origin | 403 | {"outcome":"invalid"} |
| foreign origin | 403 | {"outcome":"invalid"} |
| honeypot | 400 | {"outcome":"invalid"} |
| malformed json | 400 | {"outcome":"invalid"} |
| text body | 415 | {"outcome":"invalid"} |
| restarted receipt | 200 | {"notice":"unconfigured"} |

The contact and quote receipts matched the stored email, message, organization, and line. The changed-body response was 409 and the stored contact message stayed the original text. The two concurrent posts returned one `recorded` and one `replay` for the same receipt. Unauthorized ingress and recovery returned 401 `{"outcome":"unavailable"}` and did not add a receipt. Recent headers omitted email and message. After about 1.5 seconds, and again after a backend restart, notice remained `unconfigured`. Restart preserved receipt `k97769tmwh6cdqeb3qa4cfq7a98hn3at`.

| Public call | HTTP | Function status | Accepted | Error |
| --- | --- | --- | --- | --- |
| query storefronts:stats | 200 | success | true |  |
| mutation intake:accept | 200 | error | false | Could not find public function for 'intake:accept'. |
| query intake:listRecent | 200 | error | false | Could not find public function for 'intake:listRecent'. |
| query intake:read | 200 | error | false | Could not find public function for 'intake:read'. |
| action intake:notify | 200 | error | false | Could not find public function for 'intake:notify'. |

`storefronts:stats` succeeded on this local deployment, which has no catalog rows. The internal intake paths were not accepted and their bodies did not contain the fixture messages.

| Page | Status |
| --- | --- |
| /contact | 200 |
| /request-a-quote | 200 |
| /how-ordering-works | 200 |
| /urgent-care-solutions | 404 |
| /privacy-policy | 404 |
| / | 404 |

`/urgent-care-solutions` and `/privacy-policy` are the draft business pages. Their statuses above are the live responses. Route smoke printed `marketing route smoke ok`.

Local codegen added `http` and `intakePayload` to `packages/backend/convex/_generated/api.d.ts`. That is the generated map drift. No cloud deployment was used.

## Boundaries

WMS `/intake` and `/intake/[receiptId]` call `requireWmsAccess()` before the private readers. The portal layout does too. Clerk sign-in was not exercised, so this is source order evidence, not a signed-in WMS page proof.

`parseIntakeAck` rejects a recorded or replay object without a nonempty receipt and a known notice. That check lives in the shared parser used by the browser poster and the Next handler. The four malformed samples return null in this process. The production server was rebuilt from that source when the previous build was older. Browser keyboard, media, and performance checks were not run.

Convex-test was not used as the persistence proof. The rows above were read back through the bearer-protected HTTP endpoints on the local backend.

## Ack fix review

`parseIntakeAck` is the shared gate. `post-intake.ts` and `intake-server.ts` both parse the response with it before treating a request as recorded. A recorded or replay object without a nonempty receipt id and a known notice returns null, and both callers then keep the attempt as unconfirmed. This process rejected the four malformed samples. `apps/marketing` `tsc --noEmit` and `tsx scripts/verify-intake.ts` passed after this verification. The pre-fix failure was not replayed by checking out the parent tree.

The production build used for the loopback was rebuilt with `NEXT_PUBLIC_MARKETING_URL=http://127.0.0.1:3003` because the previous build was older than the acknowledgement fix and its canonical origin was `http://localhost:3002`.

## Comment review

The M3 diff adds one application comment, in `packages/backend/convex/intake.ts`, explaining that the receipt reader also accepts a convex-test id suffix. There were no new `eslint-disable`, `@ts-expect-error`, or `@ts-ignore` suppressions in the application diff. The comment was left in place. This unit did not edit application behavior. Generated Convex files keep their own generated header.

## Decision trail

`2026-11-05T22:18:17Z` says the acknowledgement regression failed before the fix and that marketing and backend checks passed after it. The current `verify-intake.ts` encodes the four malformed cases, and those checks passed here. The "failed before" half was not re-executed from the parent tree.

`2026-11-05T19:56:49Z` says M2 head `9fcf45f` remains unmerged. PR 38 was open, unmerged, and still at `9fcf45fc96fc296d59059ac779846cc8ea116155` when checked.

`docs/marketing-evidence/M3/implementation.md` says route smoke was not executed and that local persistence was not shown. That was true for the implementation commit. This file is the later loopback record.

## Deferred

Browser keyboard lanes, screenshots, media, and performance probes were not run. Clerk sign-in was not exercised, so WMS recovery is source-order evidence plus the bearer-protected HTTP read, not a signed-in warehouse page. No customer email was sent. Shop and WMS commerce rows were not written by this local intake deployment.
