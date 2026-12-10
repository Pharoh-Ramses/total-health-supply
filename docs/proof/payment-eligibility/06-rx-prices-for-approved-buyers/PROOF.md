# Proof packet: 06-rx-prices-for-approved-buyers

## Provenance

- **Application commit:** `9251a161addcd8db0a5b5cb982bc23bb8a410fed`. No application code changed after it. This packet is a docs-only follow-up commit.
- **Branch:** `t3/rx-prices-for-approved-buyers`, from `origin/main` at `2d92b5ccdecd3ed5e32d1e87b5fb5d75cbad5e96`.
- **Standard:** `docs/agents/proof-review.md`, Tier 1 (public price gate, Rx approval).
- **Date (UTC):** 2026-12-10.
- **Runtime:**
  - Bun and Vitest 3.2.7. Backend suites run in `convex-test` on edge-runtime, web suites run in Node.
  - Live checks use `next build && next start` (Next.js 16.2.9, Turbopack) against Convex dev `dev:cheerful-crow-480` and the Clerk dev instance.
  - The browser is headless Chromium 159 through `playwright-core` 1.65.2.
- **What was mocked:**
  - `convex/rxAccess.test.ts` runs the real `commerce.rxAccess` query in `convex-test`, with the date pinned to 2026-12-05.
  - `apps/web/test/rx-prices.test.ts` mocks only edges. It fakes the Convex client transport (answers by function name), the cart cookie store, `next/cache`, the customer session, and the order lookup used by reorder. The code under test (`queries.ts`, `rx-price.ts`, `rx-access.ts`, the member route, `json-ld.ts`, and `actions/cart.ts`) runs unmocked.
  - Live checks mock nothing.
- **Dev push:** Convex dev already held PR 05's `storefrontOrders.eligibility` field, so this branch alone would not push. The functions on dev during the live checks came from a throwaway local merge of this branch with PR 05 (`fb29157`). The web build under test was the application commit alone.
- **Who ran it:** Agent, lane `pr06`, holding the dev lock for the live checks.

## Claims

From `.scratch/payment-eligibility/issues/06-rx-prices-for-approved-buyers.md` and [ADR 0006](../../../adr/0006-payment-method-follows-the-strictest-sku-class.md):

1. Every public output of a provider-only SKU carries no price: product page HTML, catalog cards, search, JSON-LD, and `llms.txt`. Each shows "Rx: licensed practitioners only" or omits the offer.
2. One answer decides who sees an Rx price. `commerce.rxAccess` returns `approved` only when the client user's client has Rx approval in some state.
3. A client user whose client has Rx approval reads Rx prices from `GET /member/rx-products` (private, no-store), sees the price and Add to cart, and can take the line to checkout.
4. The cart server action refuses an add or a reorder holding a provider-only SKU unless the shopper's client has Rx approval. The refusal holds for a direct request, not only a hidden button.
5. Catalog routes keep their build mode. Every route `main` builds as static stays static, and the signed-out product page p50 stays within 50 ms of `main`.

## Behavior map

The rule is `buyerRx` in `packages/backend/convex/lib/payment.ts` with no ship-to state. Rx approval in any state counts as approved. Checkout keeps the per-state rule from PR 03.

| Output | Signed out | Client user, approved membership, no Rx approval | Client user whose client has Rx approval |
| --- | --- | --- | --- |
| Product page HTML (server) | No Rx price, no `offers`, notice and Prescription access link | Same HTML | Same HTML |
| Product page after hydration | Notice, no Add to cart. The member route is not called | Notice, no Add to cart. The member route returns `{}` | Price and Add to cart from the member route |
| Catalog card, search result | "Rx: licensed practitioners only" | Same | Price, plus Add to cart on cards |
| `/api/search` JSON (public, `s-maxage=60`) | No Rx price | Same | Same |
| Product JSON-LD | No `offers` for provider-only | Same | Same |
| `llms.txt` (static) | No prices. One sentence says Rx is for licensed practitioners | Same | Same |
| `GET /member/rx-products` | Proxy `auth.protect()` stops it (inferred from code) | `{ bySlug: {} }` | Priced provider-only products only |
| Cart action: add or reorder with a provider-only line | Refused, cart not saved | Refused, cart not saved | Added |
| Cart action: OTC line only | Added | Added | Added |

## Receipts

### Automated checks on `9251a161addcd8db0a5b5cb982bc23bb8a410fed`

| Claim | Command (from the repo root) | Exit | Artifact | Observed |
| --- | --- | ---: | --- | --- |
| 1, 3, 4 | `(cd apps/web && bunx vitest run --reporter=verbose test/rx-prices.test.ts)` | 0 | [`checks/web-rx-prices.txt`](checks/web-rx-prices.txt) | 6/6 passed. Public reads null every Rx price field and keep OTC prices. JSON-LD has no `offers` for provider-only and an `Offer` at `"29.40"` for OTC. The member route returns `{}` signed out or denied. The cart action refuses an Rx add and a reorder without approval and never calls `saveCart`. |
| 2 | `(cd packages/backend && bunx vitest run --reporter=verbose --environment edge-runtime convex/rxAccess.test.ts convex/access.test.ts)` | 0 | [`checks/backend-rx-access.txt`](checks/backend-rx-access.txt) | 12/12 passed. A verified TX license on an approved membership gives `approved`. No license gives `no_license`, an expired license gives `expired`, a requested license or a pending membership gives `not_approved`, and an unauthenticated call rejects. The access registry lists `commerce:rxAccess` as `shopper`. |
| All | `bash -c 'bun run test && bun run typecheck && bun run lint && (cd apps/wms && bunx tsc --noEmit -p .) && echo "all gates passed"'` | 0 | [`checks/workspace-gates.txt`](checks/workspace-gates.txt) | Backend 40 files (445/445), web 19 files (167/167), WMS 23 files (217/217). Typecheck, lint, and WMS `tsc` passed. |

### Production build checks (`next build && next start`, Convex dev, dev lock held)

| Claim | Command | Exit | Artifact | Observed |
| --- | --- | ---: | --- | --- |
| 1 | `checks/live/leak.sh <main\|branch> <out>`, with each build served on :3000 | not captured, output complete | [`checks/html-leak.txt`](checks/html-leak.txt) | The signed-out Rx page on `main` holds `25.4` 6 times, `$25.40` twice, `"offers"` once, and "Add to cart" twice. On the branch all four are 0, and the notice and the Prescription access link appear once each. The OTC page is unchanged (`$14.50` 3 times, `"offers"` once). |
| 5 | `cd apps/web && bunx next build` on `main`, the branch, and shape B | 0 (branch, B). `main` printed its full table | [`checks/build-routes.txt`](checks/build-routes.txt) | The branch route table equals `main` plus `ƒ /member/rx-products`. `llms.txt` stays `○` (static, 1h). Catalog routes were already `ƒ` on `main` because the `(site)` layout reads the cart cookie. |
| 5 | `checks/live/probe.sh <label> <out>`, 8 rounds run in the order main1, A1, main2, B1, A2, main3, B2, A3 | not captured, 320 of 320 samples HTTP 200 | [`checks/perf-probe.txt`](checks/perf-probe.txt) | Rx page p50 by round: main 80.3, 79.6, 86.8 ms. A 94.1, 81.9, 84.2 ms. B 80.9, 83.4 ms. The median of A's rounds is 3.9 ms above main's on the Rx page and 1.4 ms above on the OTC page. A1's +13.8 ms did not repeat when rounds alternated, and main moved 7.2 ms between rounds, so A1 reads as drift in the dev deployment. The 50 ms bar holds in every round. |
| 1, 3, 4 | `node checks/live/tour.mjs <out>` | 0, inferred: the script exits 0 only when all three pass | [`checks/live-tour.txt`](checks/live-tour.txt) | `PASS {"A":true,"B":true,"C":true}` |

### Live screens (1440x900, light, product `APO 60505614804`, provider-only, $25.40)

| Check and persona | Action | Capture | Observed state |
| --- | --- | --- | --- |
| A, signed out | Open the product page, then replay C's captured Add to cart server action request | [`media/a-signed-out-product.png`](media/a-signed-out-product.png) | "Rx: licensed practitioners only" with a Prescription access link. No price, no Add to cart. The page never calls the member route. The replayed action answers HTTP 200 with the Rx refusal and `added=false`. |
| B, approved member with no Rx approval (`council-tour-checkout-norx`) | Sign in, open the product page, call `/member/rx-products` directly, replay the server action | [`media/b-no-rx-product.png`](media/b-no-rx-product.png) | Same screen as A. The member route answers `{"bySlug":{}}`. The replayed action is refused with `added=false`. |
| C, client with Rx approval for TX (`council-tour-checkout-rx`) | Sign in, open the product page, click Add to cart | [`media/c-rx-approved-product.png`](media/c-rx-approved-product.png) | `$25.40` and Add to cart. The member route answers HTTP 200 with `price: 25.4`. |
| C, continued | Open `/checkout` | [`media/c-rx-approved-checkout.png`](media/c-rx-approved-checkout.png) | The order summary holds the ceftriaxone line at `$25.40` with a Prescription badge, Pay by invoice, and "Your practice is approved to order prescription products for delivery to Texas." Cart badge 1. No order was placed. |

To rerun the live checks:

1. Push the functions to a Convex deployment.
2. Serve `cd apps/web && bunx next build && bunx next start --port 3000`.
3. Run the scripts in `checks/live/`.

`tour.mjs` imports `playwright-core` 1.65.2, so copy it into a folder with that package installed. `CHROMIUM` sets the browser path (default `/usr/bin/chromium`). The only edit to the committed `tour.mjs` after the run is that environment variable.

## Falsification

`bash docs/proof/payment-eligibility/06-rx-prices-for-approved-buyers/checks/falsify.sh` breaks each guard in turn, runs the test that should catch it, and restores the file. It exited 0: all 5 mutants were killed and `git diff --exit-code` was 0 afterwards. Output: [`checks/falsification.txt`](checks/falsification.txt).

| Mutant | File | Change | Caught by |
| --- | --- | --- | --- |
| Public reads keep Rx prices | `apps/web/lib/catalog/rx-price.ts` | `if (!isRxProduct(product)) return product;` becomes `return product;` | "public catalog reads carry no Rx price…" (1 of 6 failed) |
| JSON-LD offers an Rx product | `apps/web/lib/seo/json-ld.ts` | `offers: isRxProduct(input) ? undefined : offers` becomes `offers` | "product JSON-LD omits offers…" (1 of 6 failed) |
| Cart action skips the Rx check | `apps/web/app/actions/cart.ts` | `refusesRx` returns `false` | "the cart action refuses an Rx add…" and "a reorder holding an Rx line is refused…" (2 of 6 failed) |
| Member route skips Rx approval | `apps/web/lib/catalog/rx-access.ts` | Drops `!(await shopperHasRxApproval())` | "the member route gives Rx prices only…" (1 of 6 failed) |
| `rxAccess` ignores the membership | `packages/backend/convex/commerce.ts` | Passes `buyerRx` a client whose membership is forced to approved | "a client without Rx approval is denied with the reason" (1 of 3 failed) |

The live leak check can fail too. Against the `main` build it counts `$25.40` twice and one `"offers"` on the signed-out Rx page ([`checks/html-leak.txt`](checks/html-leak.txt)).

## Open gates

- **Catalog cards and search results, live: `INCONCLUSIVE`.** The THS storefront on dev is in grouped mode with 0 active products, so `/products`, categories, and search list nothing on dev. Product pages still resolve by slug. Cards and search are covered by the unit test for claim 1 only.
- **Signed-out direct `GET /member/rx-products`: not captured live.** `auth.protect()` in `proxy.ts` covers `/member(.*)`. The route also returns `{}` without a shopper client (unit test).
- **Shape B signed-in cost: not measured.** The probe is signed out, as the issue asks. A signed-in B request would add `auth()` and a Convex `rxAccess` call to each render.
- **Approved shopper sees the notice first.** For a client with Rx approval, the notice shows until `/member/rx-products` answers after hydration. The delay was not measured.
- **Outside this change, present on `main`:**
  - Convex public `storefronts.*` queries still return Rx prices to a direct API caller. Checkout prices from them.
  - Marketing highlight cards (`apps/marketing/lib/public-catalog.ts`) would show the price of a featured provider-only SKU.
  - The account product workspace shows the catalog price of saved provider-only products to any signed-in client user.
  - Cookie carts filled before this change may hold Rx lines. Checkout still removes them for a client without Rx approval for the ship-to state.
- **Human acceptance required.** This is a Tier 1 public price gate. It does not auto-merge.
