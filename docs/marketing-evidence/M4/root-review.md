# M4 foundation root review

PR40 is based on `feat/marketing-m3`, with implementation head `98fe91ee147900f18646b209a6c9314c009d5c37` before these verification corrections. Its branch is `t3/m4-native-routing-foundation`, in a separate tool-created worktree. Root M3 remains at `ffbdba6`; main and M2 are unchanged.

Root read the route manifest, both configs, link changes, and the action probe. A production-build loopback rerun passed after strengthening foreign-Origin rejection: the response must be an error, the shop log must identify this request's invalid origin and `Invalid Server Actions request`, and the response must contain no replacement cart cookie. A generic failure or unchanged hand-supplied cookie no longer passes by itself. The route package checks passed too.

The add-action proof is narrower than a rendered product journey. The probe obtains the exported action id from the server manifest, verifies it in a served client chunk, then sends synthetic product arguments. No catalog is configured, so it has not rendered a valid product detail or exercised its button. The cart and its update-action chunk do render, and the HTTP quantity action changes the cookie and rendered quantity. Browser interaction remains untested.

Root also reproduced a stale verification receipt: forcing the Next executable to a missing temporary file exited 1 but left a previously successful JSON receipt marked `passed: true`. The catch handler now always records the current failure. A second temporary fault-injection run exited 1, included the expected build failure, and replaced the old receipt with `passed: false`. These temporary copies changed only the probe's Next executable and output directories; application files and real build binaries were preserved. A full normal loopback passed afterward and refreshed the committed receipt.

Standalone rollback requires rebuilding and restarting both apps with standalone configuration. Unsetting a runtime variable does not replace compiled asset paths. A rollback rehearsal is still open.

This is a local HTTP routing and action checkpoint. It is not complete M4 verification. A valid rendered product journey, signed-in Clerk/WMS, browser interaction, remote image coverage, public-file and metadata ownership, composite discovery/indexing, performance, and hosted rollback remain open. Account/payment responses from the synthetic Clerk configuration are 500 and establish no working authentication. Business content is still draft-only and its 404s block public cutover. No business page was published or deleted and no cloud backend or manual Vercel deployment ran.

## Later product proof and navigation corrections

The independent pass at `7fc42bb` added a probe-owned read-only catalog fixture and rendered the actual product detail before calling its emitted add action. That closes the earlier CLI product-rendering gap for mocked catalog data. See `independent-review.md` and the refreshed loopback receipts. Browser use and live inventory remain unverified.

That review and Cursor identified three contact links still using `next/link`, plus composite marketing links that could point at the standalone shop origin. Root changed those three contact controls to `ZoneLink`. Composite marketing config now derives both public marketing and shop URL values from the already validated public origin, without exposing the upstream. Standalone configuration remains unchanged.

The probe now deliberately sets the shop URL to the internal origin and the marketing URL to an unrelated `.invalid` origin. It requires the rendered marketing navigation to retain the validated public cart/catalog URLs. This new check failed before the config fix. After the fix the full production-mode loopback passed, including the rendered product, cart update, optimizer, and CSRF checks. Marketing and shop tests and lint on the changed files passed. Signed-in navigation remains an open browser/auth gate.
