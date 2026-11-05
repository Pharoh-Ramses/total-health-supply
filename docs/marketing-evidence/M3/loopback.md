# M3 local intake loopback

This run used the worktree at `/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3` on `feat/marketing-m3`, HEAD `5e9167d62af9cca08dd491dcebbda5f9aa7324a2` at the start of the run. Bun 1.3.14. The shared catalog deployment was not selected. No SendGrid credential was loaded. Port 3002 was not bound by this check and was not listening.

## Target

`packages/backend/.env.local` already existed and named an anonymous deployment. Inherited selector names cleared for every child process: none were set. `CONVEX_AGENT_MODE=anonymous`.

The selected deployment is `anonymous:anonymous-agent`. Cloud URL `http://127.0.0.1:3220`. HTTP actions URL `http://127.0.0.1:3221`. Env file keys: CONVEX_DEPLOYMENT, CONVEX_SITE_URL, CONVEX_URL. Convex function env names: INTAKE_BEARER. The fixture bearer and admin key are not recorded.

Marketing reused and served http://127.0.0.1:3003. Commands, from the repo root, with those selectors unset:

```
/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3/node_modules/.bin/convex dev --once --skip-push --typecheck disable --codegen disable --tail-logs disable --local-cloud-port 3220 --local-site-port 3221
/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3/node_modules/.bin/convex dev --env-file packages/backend/.env.m3-local --typecheck disable --codegen disable --tail-logs disable --local-cloud-port 3220 --local-site-port 3221
/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3/node_modules/.bin/convex env --env-file packages/backend/.env.m3-local set INTAKE_BEARER --from-file <private-file>
/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3/node_modules/.bin/next start --hostname 127.0.0.1 --port 3003
/tmp/bun-1.3.14/bin/bun x tsx scripts/route-smoke.ts
/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3/node_modules/.bin/convex codegen --typecheck disable
```

The first command runs only when `.env.local` is absent. Later Convex dev and env commands pass the isolated env file. Codegen reads the anonymous `.env.local` because this CLI has no `--env-file` on `codegen`. Private CLI logs stayed in `/tmp/m3-loopback`.

## Results

| Check | HTTP | Body |
| --- | --- | --- |
| contact recorded | 200 | {"outcome":"recorded","receiptId":"k9792msb9vfx5gcnxsegaex0nh8hn3g0","notice":"unconfigured"} |
| contact replay | 200 | {"outcome":"replay","receiptId":"k9792msb9vfx5gcnxsegaex0nh8hn3g0","notice":"unconfigured"} |
| contact conflict | 409 | {"outcome":"conflict"} |
| private receipt | 200 | {"found":true} |
| quote recorded | 200 | {"outcome":"recorded","receiptId":"k97ayfpf29zwvbcdrk31fe5wd98hm9q0","notice":"unconfigured"} |
| concurrent contact | 200 | [{"status":200,"ack":{"outcome":"recorded","receiptId":"k9707bzhnbmpgw4kqmgm8tkwnn8hnaay","notice":"unconfigured"}},{"status":200,"ack":{"outcome":"replay","receiptId":"k9707bzhnbmpgw4kqmgm8tkwnn8hnaay","notice":"unconfigured"}}] |
| unauthorized 1 | 401 | {"outcome":"unavailable"} |
| unauthorized 2 | 401 | {"outcome":"unavailable"} |
| unauthorized 3 | 401 | {"outcome":"unavailable"} |
| unauthorized 4 | 401 | {"outcome":"unavailable"} |
| unauthorized 5 | 401 | {"outcome":"unavailable"} |
| recent headers | 200 | {"count":12} |
| missing origin | 403 | {"outcome":"invalid"} |
| foreign origin | 403 | {"outcome":"invalid"} |
| honeypot | 400 | {"outcome":"invalid"} |
| malformed json | 400 | {"outcome":"invalid"} |
| text body | 415 | {"outcome":"invalid"} |
| restarted receipt | 200 | {"notice":"unconfigured"} |

The contact and quote receipts matched the stored email, message, organization, and line. The changed-body response was 409 and the stored contact message stayed the original text. The two concurrent posts returned one `recorded` and one `replay` for the same receipt. Unauthorized ingress and recovery returned 401 `{"outcome":"unavailable"}` and did not add a receipt. Recent headers omitted email and message. After about 1.5 seconds, and again after a backend restart, notice remained `unconfigured`. Restart preserved receipt `k9792msb9vfx5gcnxsegaex0nh8hn3g0`.

| Public call | HTTP | Function status | Accepted | Error |
| --- | --- | --- | --- | --- |
| query storefronts:stats | 200 | success | true |  |
| mutation intake:accept | 200 | error | false | [Request ID: 9e1ca03a1fae8693] Server Error Could not find public function for 'intake:accept'.  |
| query intake:listRecent | 200 | error | false | [Request ID: d2b780cede9437e0] Server Error Could not find public function for 'intake:listRecent'.  |
| query intake:read | 200 | error | false | [Request ID: 9fee0a078426c8c9] Server Error Could not find public function for 'intake:read'.  |
| action intake:notify | 200 | error | false | [Request ID: 561255d6212c30ed] Server Error Could not find public function for 'intake:notify'.  |

`storefronts:stats` is the public control on this empty local deployment. The internal intake paths were not accepted and their bodies did not contain the fixture messages.

| Page | Status |
| --- | --- |
| /contact | 200 |
| /request-a-quote | 200 |
| /how-ordering-works | 200 |
| /urgent-care-solutions | 404 |
| /privacy-policy | 404 |
| / | 404 |

`/urgent-care-solutions` and `/privacy-policy` are the draft business pages. Their statuses above are the live responses. Route smoke printed `marketing route smoke ok`.

Generated diff for `packages/backend/convex/_generated`: none.

## Boundaries

WMS `/intake` and `/intake/[receiptId]` call `requireWmsAccess()` before the private readers. The portal layout does too. Clerk sign-in was not exercised, so this is source order evidence, not a signed-in WMS page proof.

`parseIntakeAck` rejects a recorded or replay object without a nonempty receipt and a known notice. That check lives in the shared parser used by the browser poster and the Next handler. The four malformed samples return null in this process. The production server was rebuilt from that source when the previous build was older. Browser keyboard, media, and performance checks were not run.

Convex-test was not used as the persistence proof. The rows above were read back through the bearer-protected HTTP endpoints on the local backend.
