# Proof packet: 04-restricted-sku-class

## Provenance

- **Application commit:** `a020f96b111116b23ec98a90a2e6c82f1baafe6f` (no edits to application code after this commit)
- **Branch:** `t3/restricted-sku-class` (base `main` at `830d8984d13eddec7cd598c9e4122f1341621f50`)
- **Pull request:** [#91](https://github.com/Pharoh-Ramses/total-health-supply/pull/91)
- **Standard:** `docs/agents/proof-review.md` (Tier 1)
- **Date (UTC):** `2026-12-08`
- **Runtime:** Bun + Vitest 3.2.7 (`convex-test` edge-runtime for backend, Node for web and WMS), `tsx` 4.20.5 on Node v26.14.0
- **What was mocked:**
  - `domain.test.ts` runs pure domain logic with zero mocks.
  - `convex/products.test.ts`, `convex/wooSync.test.ts`, and `verify:fulfillment` run real Convex queries and mutations in `convex-test` edge-runtime (external WooCommerce HTTP transport mocked only at the fetch boundary in `wooSync.test.ts`).
  - `apps/wms/lib/catalog-csv.test.ts` runs the real CSV parser with zero mocks.
- **Who ran it:** Agent, against committed `a020f96b111116b23ec98a90a2e6c82f1baafe6f` (with falsifications isolated in a clean detached worktree at `a020f96b111116b23ec98a90a2e6c82f1baafe6f`).

## Claims

From `GLOSSARY.md` (**SKU class**) and `.scratch/payment-eligibility/issues/04-restricted-sku-class.md`:

1. `restricted` ("Restricted: controlled, compounded, or peptide") is a fourth **SKU class** in `schema.ts` and `packages/backend/convex/lib/domain.ts`, and `canListDistributionClass` refuses it with code `restricted` across every channel kind (`owned_storefront`, `client_storefront`, `consumer_marketplace`, `undecided`, `undefined`) and every channel policy combination.
2. When staff mark a **SKU** `restricted`, it leaves the THS storefront product URL and search (`listingBlocks: [{ block: "distribution_class" }]`), and returns when reclassified to a sellable class; a grouped **product** takes the strictest class among its active variants (`restricted` -> `provider_only` -> `otc`) while leaving non-restricted sibling variants listed.
3. WooCommerce product sync does not overwrite a `restricted` class set by staff, and the WMS product editor, catalog filters, storefront catalog view, and CSV import (`parseCatalogCsv`) accept `restricted` while rejecting unknown classes.
4. Adding `v.literal("restricted")` to `distributionClass` in `packages/backend/convex/schema.ts` preserves bounded warehouse stock conservation and terminal retry safety across both verification scopes.

## Behavior map

| SKU class (`distributionClass`) | `canListDistributionClass` (any channel kind / policy) | Storefront listing & search | Parent product rollup (`STRICTEST_CLASS_FIRST`) | WMS CSV parser (`parseCatalogCsv`) | WooCommerce sync after staff edit |
| --- | --- | --- | --- | --- | --- |
| `otc` | Allowed when `listsOtc: true` | Listed when offered & priced > 0 | Lowest precedence (`3`) | Accepted (`otc`) | Keeps staff edit |
| `provider_only` | Allowed on `owned_storefront` / `client_storefront` when `listsProviderOnly: true`; refused on `consumer_marketplace` | Listed on allowed storefronts (checkout gated by PR #93) | Outranks `otc` (`2`) | Accepted (`provider_only` / `provider`) | Keeps staff edit |
| `restricted` | **Refused** (`{ ok: false, code: "restricted" }`) for **every** channel kind & policy | **Never listed** (removed from product page & search; `block: "distribution_class"`) | **Highest precedence (`1`)** — restricts parent product while sibling OTC variants remain listed | Accepted (`restricted`) | Keeps `restricted` |
| `unclassified` | **Refused** (`{ ok: false, code: "unclassified" }`) | **Never listed** | Fallback when no active variant matches above | Accepted (`unclassified` / blank) | Keeps staff edit |
| Unknown string (e.g. `controlled`) | Invalid at Convex schema validator | Rejected | Rejected | **Refused** with row issue naming the four valid classes | Not written |

## Receipts

### Automated checks (commit `a020f96b111116b23ec98a90a2e6c82f1baafe6f`)

| Claim | Command | Exit | Artifact | Observed result |
| --- | --- | ---: | --- | --- |
| 1, 2, 3 — Channel listing refusal matrix, storefront unlisting & relisting, parent rollup (`STRICTEST_CLASS_FIRST`), Woo sync preservation | `bun run --cwd packages/backend tsx domain.test.ts && bun run --cwd packages/backend vitest run --reporter=verbose --environment edge-runtime convex/products.test.ts convex/wooSync.test.ts` | `0` | [`checks/backend-restricted-class.txt`](checks/backend-restricted-class.txt) | `domain.test.ts`: `domain: all checks passed` (all 20 channel-kind x policy combinations return `code: "restricted"`). Vitest: 2 files, **21/21 passed**. Confirms `TRZ-1` disappears from `getListingBySlug` (`null`) and `search` (`[]`) with `listingBlocks: [{ block: "distribution_class" }]`, reappears when reclassified to `provider_only`; mixed `SEM-BX` (OTC) + `SEM-CS` (restricted) rolls parent product `Semaglutide Pen` up to `restricted` while catalog lists only the OTC variant (`variantCount: 1`, `$10`); Woo sync keeps staff-set `restricted`. |
| 3 — WMS catalog CSV import accepts `restricted` and rejects unknown classes + full WMS suite | `bun run --cwd apps/wms vitest run --reporter=verbose lib/catalog-csv.test.ts && bun run --cwd apps/wms test` | `0` | [`checks/wms-csv-and-catalog.txt`](checks/wms-csv-and-catalog.txt) | `catalog-csv.test.ts`: **2/2 passed** (`restricted` parsed; unknown `controlled` rejected with issue). Full WMS suite: 18 files, **153/153 passed**. |
| 4 — Bounded exhaustive fulfillment stock conservation and terminal retry safety (`schema.ts` touched) | `bun run --cwd packages/backend verify:fulfillment && bunx tsc --project packages/backend/verification/tsconfig.json --noEmit` | `0` | [`checks/fulfillment-stock-verify.txt`](checks/fulfillment-stock-verify.txt) | `lifecycle`: 10 scenarios, 332 states, 984 transitions, `violations: []`. `with-adjustments`: 10 scenarios, 6,330 states, 9,724 transitions, `violations: []`. Verification `tsc`: exit `0`. |
| Full workspace regression, typecheck, and lint | `bun run --cwd packages/backend test && bun run --cwd apps/web test && bun run typecheck && (cd apps/wms && bunx tsc --noEmit) && bun run lint` | `0` | [`checks/workspace-gates.txt`](checks/workspace-gates.txt) | Backend 35 vitest files + 3 `tsx` scripts (**339/339**), web 16 files (**129/129**), WMS 18 files (**153/153**), root `typecheck` exit `0`, WMS `tsc --noEmit` exit `0`, `lint` exit `0`. |

## Falsification

Every guard was broken one at a time in an isolated detached worktree at `a020f96b111116b23ec98a90a2e6c82f1baafe6f`, confirmed to fail with exit code `1` on the exact expected assertion, restored byte-for-byte (`git diff --exit-code` = `0`), and confirmed green again — [`checks/restricted-guard-falsification.txt`](checks/restricted-guard-falsification.txt):

1. **Mutant 1a (`packages/backend/convex/lib/domain.ts`, `canListDistributionClass` returns `{ ok: true }` for `"restricted"`):**
   - `bun run --cwd packages/backend tsx domain.test.ts` **FAILED** (exit `1`: `AssertionError [ERR_ASSERTION]: actual 'listed' !== expected 'restricted'` at `domain.test.ts:53`). Restored -> exit `0` (`domain: all checks passed`).
2. **Mutant 1b (`packages/backend/convex/lib/domain.ts`, same mutation against Convex storefront queries):**
   - `bun run --cwd packages/backend vitest run --environment edge-runtime convex/products.test.ts` **FAILED** (exit `1`, 2/8 failed: `getListingBySlug` returned the restricted `TRZ-1` object instead of `null`, and `Semaglutide Pen` listed `variantCount: 2, maxRetailPrice: 90` instead of `variantCount: 1, maxRetailPrice: 10`). Restored -> exit `0` (8/8 passed).
3. **Mutant 2 (`packages/backend/convex/lib/products.ts`, omit `"restricted"` from `STRICTEST_CLASS_FIRST`):**
   - `bun run --cwd packages/backend vitest run --environment edge-runtime convex/products.test.ts` **FAILED** (exit `1`, 1/8 failed: grouped parent product `Semaglutide Pen` rolled up to `distributionClass: "otc"` instead of `"restricted"`). Restored -> exit `0` (8/8 passed).
4. **Mutant 3 (`apps/wms/lib/catalog-csv.ts`, remove `if (normalized === "restricted") return "restricted";`):**
   - `bun run --cwd apps/wms vitest run lib/catalog-csv.test.ts` **FAILED** (exit `1`, 1/2 failed: `parse("restricted")` returned `rows: []` with an issue instead of parsing the row). Restored -> exit `0` (2/2 passed).

## Open gates

- **Live WMS & storefront walkthrough Steps A–C (`INCONCLUSIVE`):** Editing a SKU to `restricted` on WMS, confirming its live THS product page and search drop it and reclassifying restores it, and running a live WMS CSV import against `dev:cheerful-crow-480` have not been run yet. This branch is based on `main` (`830d898`), whereas `dev:cheerful-crow-480` currently holds documents written under PR #90 (`clients.licenses`) and PR #93 (`storefrontOrders.checkoutAttempt`); pushing a `main`-based schema to `dev:cheerful-crow-480` would fail Convex schema validation against existing dev data (which we do not delete). Run Steps A–C (and capture WMS/shop screenshots in `media/`) once PR #90 and PR #93 land on `main` or against a dedicated preview Convex deployment.
- **Merge order coordination with PR #93 (`t3/rx-checkout-invoice`):** PR #93 types `METHOD_BY_CLASS` as `Record<DistributionClass, PaymentMethod | null>`. Whichever of PR #91 or PR #93 merges second must add `restricted: null` to `METHOD_BY_CLASS` (enforced by TypeScript) so `paymentPlan` removes any restricted line already sitting in a saved cart or automatic reorder with reason `not_sold`.
- **Post-release operator data action:** Marking the five existing peptide SKUs (including semaglutide and tirzepatide) `restricted` in WMS is an operator data edit after release; shoppers see no change until staff mark a SKU `restricted`.
- **Human acceptance required:** Tier 1 SKU-class and catalog-listing gate; does not auto-merge.
