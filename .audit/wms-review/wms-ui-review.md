# WMS staff UI and comment review

Reviewed the actual working checkout at `/home/ramses/.t3/worktrees/total-health-supply/t3-ab09c1d8` against baseline `454ebe2`. No product files changed. Two temporary review tests were run and removed. No browser session or live services were used.

## Findings

1. New product publish does not create a fulfillable THS product. `skus.createProduct` creates the SKU and retail listing, and `skus.publish` succeeds, but `fulfillment.resolveItems` requires a wholesale price for THS at `packages/backend/convex/fulfillment.ts:79-83`. The product editor offers no wholesale price. A fresh staff-created product therefore produces held paid orders until the staff discover and configure secondary Clients pricing. Reproduced through actual Convex handlers in a temporary test. `NEW-STAFF` active/OTC/retail10/weight1 published, and paid `acceptCheckout` returned `{kind:'held',reason:'no_wholesale_price'}`. Parent received the proof. Fix by making owned THS retail order fulfillment independent of wholesale client pricing, or adding this required setup to publish validation and the editor. A create/publish/paid-checkout regression must use a genuinely new SKU.

2. Additive receipt corrections have no retry identity. `apps/wms/app/(portal)/receiving/[id]/page.tsx:18` resubmits the same delta and reason after a successful correction, and `inventory.correctReceipt` creates another movement on each call. A lost response and retry can double the delta. Parent accepted the finding and is adding correction operation ID plus digest replay and client identity retention. This review did not run a correction mutation, since the missing dedupe is explicit in the handler and another review/test process was active.

## Findings resolved during review

- `order.cancel` could return `shipstation_in_flight`, while the UI displayed `Order cancelled.` Parent fixed the callback. A temporary Vitest harness invoked the actual `OrderDetail` button callback and observed `Not cancelled. The ShipStation send has no confirmed outcome yet…` for that outcome. Temporary test removed.
- Routine product details saves included unchanged `qboItemId`, which rebound the item to a newly connected company when editing a description. Parent split mapping into a separately confirmed form. Current source no longer sends `qboItemId` in the normal details form.

## Comment audit

No new `@ts-ignore`, `@ts-expect-error`, or application-code lint suppressions found. Generated Convex files retain their existing generated-file `eslint-disable` contract. No correctness suppressions to remove.

Most long comments describe retry/legacy semantics or external behavior and earn their place. Optional deletion candidates merely restate signatures:

- `apps/wms/components/use-command.ts:11` says the hook runs a staff command and retains a status line, both evident in the hook.
- `packages/backend/convex/skus.ts` comment above `createProduct` says it creates SKU and unpublished listing, which the helper body and test name already show.
- `packages/backend/convex/shipstation.ts` comment above `settle` repeats the attempt guard immediately below it.

Deletion count is zero because this review is read-only. No comments restored, no rerun, no architecture sketch, no encoding offer, and no unenforced constraint comments found.

## Audit trail flags

- The docs row at 17:13:53 names Intuit field definitions and `Finance.xsd` without a URL or saved source path. It is weak evidence for an important external API contract. Add the actual primary links or a saved research artifact.
- The 17:36:48 QuickBooks row claims the retry bound broadly, but the parent subsequently found expired leases could bypass it. Append a superseding row naming the claim-path limit fix and its regression tests. Do not erase the historical row.
- The log stops before the Codex continuation, UI implementation, production build, and independent reviews. This is incomplete at review time, not an assertion those checks failed. Append the actual commands and results before final handoff.
- The 15-test and 117-test totals are historical unit checkpoints. Do not relabel them as final totals after adding later tests.

The report does not prove live staff behavior, production configuration, or actual QuickBooks/ShipStation delivery.
