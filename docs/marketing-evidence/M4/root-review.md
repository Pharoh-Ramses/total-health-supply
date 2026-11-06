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

## Assets, discovery, and private indexing review

Root reviewed the asset/discovery implementation at `9520a3b`. The runbook now records that both configs require the upstream origin for composite validation, indexing changes require matching build/runtime configuration and a rebuild, and cloud intake deployment plus server-only settings remain necessary before intake can work publicly. WMS recovery stays on its separate host.

The marketing page metadata builder initially returned `index: true` even when the root layout required private indexing. Installed Next documents shallow metadata merging, so the child robots object replaces the layout object. A new default/private/public regression failed with `page indexing in default mode: true !== false`. The page builder now combines the site policy with the page's own noindex flag.

The full production-mode verifier then passed public composite asset/discovery checks and rebuilt both apps in private standalone mode. Actual contact, quote, and product HTML all contained `noindex`, both robots documents disallowed crawling, and legacy standalone asset URLs remained valid. The catalog remained a read-only local fixture; this is not browser or live inventory evidence.

The verifier also exposed a runtime assumption: launching via `bun x tsx` used Node, whose child process rejected Bun's `--preload` flag. The runner now selects `--require` under Node and `--preload` under Bun. The successful root rerun used `bun x tsx` after this fix. Marketing tests, changed-file lint and typecheck, shop tests, and site-routing checks passed. The next independent pass should exercise Bun directly as well.

## Management social-image correction

The final independent Bun pass found the separate management layout's missing `metadataBase`. Its noindex policy passed, but the file-based social image resolved to localhost. Root fixed the layout through the existing shared page metadata builder, retained explicit noindex, and set the configured metadata base. The probe now requires both management Open Graph and Twitter image URLs under the public `/shop-static` namespace, rather than merely allowing an absent image. Root's full Bun production loopback exited 0 after this change, and changed-file lint and shop tests passed. Application fix: `a7066c1`. Publication and every external gate remain open.
