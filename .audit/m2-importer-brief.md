# Complete the M2 importer

The user wants an editable Sanity marketing app, with the shop, WMS, and Convex keeping operational commerce ownership. Continue the existing M2 implementation. This is implementation, not a new design exercise.

You are the only code writer in `/home/ramses/.t3/worktrees/total-health-supply/t3-98834c9e`, branch `feat/marketing-m2`, current head `77019442868d3e16b53fe3e099f726c8bc98db10`. The root owns browser verification and will not edit your code while you work. Work in this existing checkout. Do not change the main checkout or create another branch or worktree. Start no subagents.

Read the relevant current code, `/home/ramses/.agents/skills/poteto-mode/SKILL.md`, the global pstack rule, TypeScript guidance, and installed Next.js guides before changing framework code. The settled architecture is in `/home/ramses/Code/total-health-supply/.audit/m2-implementation-contract.md`. Preserve that design and the root's cleanup, reference, and ID fixes.

## Implement one complete unit

Finish the missing content and asset import execution. Current `scripts/import-content.ts` only creates a dry-run manifest; `lib/cms/import-plan.ts`, `import-decide.ts`, `ids.ts`, and `html-policy.ts` contain the existing planner and policies. Reuse these instead of building a parallel importer.

- Keep dry-run as the default. Provide an explicit authenticated CLI command to apply the business corpus as drafts in project `ls1p5cep`, dataset `development`. This turn must not run that command against business content.
- Plan existing home, nine practices, three policies, global details, quotes, partners, and images. Resolve imported assets into actual schema-compatible image references with alt text and crop/hotspot where available. Use content-addressed reuse so an interrupted retry creates no duplicate assets or documents. Record unsupported or skipped content in the manifest.
- Preserve editor drafts and published edits. Create-if-absent must be race-safe. Matching source provenance skips; changed sources conflict unless an explicit expected revision authorizes an update. Never use unconditional createOrReplace. Query raw perspective for existence and keep published IDs in the public root path without periods. Existing cleanup requires the receipt revision and must stay guarded.
- Keep questionable claims as drafts or omit them. No commerce data moves into Sanity. No Convex writes or deployments. Preserve the current public renderer and contact safety fix.
- Add focused behavior verification for retry, partial progress, source conflicts, editor changes, and asset reference replacement. Prefer the real planner and evaluator. Use a local adapter or server for write semantics when no safe live fixture is necessary. Do not claim live CMS import or editor verification from local tests.
- Remove the dry-run-only apply advisory once the real command exists. Document exact dry-run and authenticated apply commands, results, and remaining gates in a focused importer evidence file under `docs/marketing-evidence/M2/`.

## Boundaries and credentials

The root has fixed Viewer access. `apps/marketing/.env.local` contains a server-only read token. Do not print it, include it in source or evidence, or copy broad CLI credentials into the app. Use `sanity exec ... --with-user-token` for authenticated execution. Standalone getCliClient without that context has no login token. CLI script arguments require `--` after Sanity flags. Bun package scripts already have correct examples for fixture cleanup.

Do not use T3 browser tools. The root is waiting for the user's Studio sign-in in an owned Preview tab. The first live editor gate is incomplete. You may implement and locally test the importer, but do not import business documents, upload business assets, publish, unpublish, delete, or modify external data in this turn. No merge, deploy, domain changes, customer messages, force-push, or watchers.

## Finish

Use Bun 1.3.14 at `/tmp/bun-1.3.14/bin/bun`; avoid unrelated lockfile changes. Run the relevant marketing tests, typecheck, lint, and build for your change. Keep existing unrelated work untouched. Review the diff, commit coherent changes, and push `feat/marketing-m2` to remote `github`. The source repository is `Pharoh-Ramses/total-health-supply`; Origin is an inbound mirror. PR #38 already exists, targets `feat/marketing-m1`, and must remain unmerged.

Link https://github.com/Pharoh-Ramses/total-health-supply/pull/38 as your next tool call when taking over or pushing. Update its body to describe actual importer capability and remaining live gates. Do not babysit or wait for CI. Stop after the bounded implementation, checks, commit, push, and handoff. Report anything incomplete plainly. Your final line must be `PR <full URL>, head <SHA>, checks and reviews <state>`.
