# M3 root review

The root reran `bun x tsx apps/marketing/scripts/verify-m3-loopback.ts` with Bun 1.3.14 after the independent verification. It exited 0 and reported `m3 loopback ok anonymous-agent receipt k9792msb9vfx5gcnxsegaex0nh8hn3g0`. The refreshed `loopback.json` and `loopback.md` contain the actual statuses and receipts. The backend remained local at ports 3220 and 3221; the marketing production server used port 3003. No mail credential was configured. The script shut down its child processes.

This repeats real persistence, replay, changed-body conflict, concurrent deduplication, authenticated receipt recovery, public function isolation, boundary rejection, and restart recovery. WMS authorization remains source-order evidence. Browser interaction, signed-in WMS recovery, and performance checks remain open. Anonymous business pages, including the homepage, remain 404 because the imported business content is unpublished. This branch is not ready for a public cutover.

The Cursor finding about a missing customer reply address was reproduced with a failing backend assertion against the outgoing payload. `notify` now sets `reply_to` from the validated stored customer name and email. The mock captures the payload without contacting SendGrid. Backend tests passed all 36 cases and backend typecheck passed after the fix. The local loopback also passed afterward with notification unconfigured; it does not prove provider delivery.

The earlier acknowledgement regression was reproduced by the root before its fix, as shown by the failing `verify-intake.ts` assertion for `{outcome: "recorded"}`. The independent verifier checked the fixed parser but did not repeat that earlier failure. Those are separate observations.

The generated API map now comes from local codegen. PRs 37, 38, and 39 remain unmerged. No cloud backend deployment, domain change, or manual Vercel deployment was performed. GitHub's existing Vercel integration starts preview checks on pushes; those checks do not deploy the standalone marketing project or prove the composite site.
