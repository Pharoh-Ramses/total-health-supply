# THS product fidelity diagrams: notes

These three diagrams show the planned end state for staff and coworkers. They are not a data contract. Evidence below was read from `github/main@a80dbf2` with `git show github/main:<path>`. No production data was read for this work.

## Files

| Diagram | Editable | Image | Excalidraw+ (view link) |
| --- | --- | --- | --- |
| 1. Where staff edit, and where customers see it | `1-where-staff-edit.excalidraw` | `1-where-staff-edit.png` | https://link.excalidraw.com/l/AV9JGJPnd25/8bzUKOnMYC5 |
| 2. Keeping products the same, old site to new | `2-product-fidelity-migration.excalidraw` | `2-product-fidelity-migration.png` | https://link.excalidraw.com/l/AV9JGJPnd25/2wMHFRk3p28 |
| 3. Proposal: one product, different agreed prices | `3-proposed-account-pricing.excalidraw` | `3-proposed-account-pricing.png` | https://link.excalidraw.com/l/AV9JGJPnd25/9evoG2HgUyl |

The Excalidraw MCP drew all three boards and rendered each PNG at 1920x1080. The `.excalidraw` files are the scene JSON from `get_scene_content`, with soft-deleted elements removed. The MCP has no SVG export, so there is no SVG.

All three boards use one legend. A solid green box is a built foundation that exists in code. A dashed amber box is proposed and not built or validated. A gray box is live today, a side system, or an example.

## Current, proposed, and not verified

| Topic | Status | Evidence |
| --- | --- | --- |
| WMS Products editor (title, description, photo, list price, categories, publish, unpublish, archive) | Built. Staff acceptance not proven. | `apps/wms/app/(portal)/products/[id]/page.tsx` |
| Shared catalog with a standard list price per listing | Built | `packages/backend/convex/schema.ts` (`skus`, `storefrontListings.retailPrice`) |
| Checkout prices from the standard listing price, with no account context | Built | `apps/web/lib/cart/checkout.ts` (`getCheckoutSummary(cart)`) |
| Marketing CMS for page copy, separate from product data | Built | `apps/marketing/app/studio/[[...tool]]/page.tsx`, `apps/marketing/package.json` |
| Customer sign-in | Built | `schema.ts` (`storefrontCustomers.clerkUserId`) |
| Wholesale client prices per SKU | Built, but these are wholesale storefront client prices. They are not a customer's negotiated checkout price. | `packages/backend/convex/clients.ts` (`setWholesalePrice`, `pricesForClient`), `schema.ts` (`wholesalePrices`) |
| Product import: identity, photos, list price, categories | Built | `packages/backend/convex/importWoo.ts` |
| Business account membership and price agreements | Proposed. Not designed or agreed. | None |
| Server-side price resolver used by page, cart, checkout, and order | Proposed | None |
| Per-account special prices exported or imported | Not verified | None |
| Full old-to-new match audit, comparison report, change log, delta imports | Proposed | None |
| Automatic sync between old and new | Not built and not planned. Every copy is one-way. | None |
| Apex and www move to the new marketing site | Planned only after sign-off. No date set. | None |

## How the principles shaped the boards

- **Model the Domain.** Diagram 3 keeps four separate things: the product, the business account, the person who signs in, and the price agreement that links an account to a product's sell unit. That is why the board shows no copy of a product per account. It is also why the account comes from sign-in membership and is never a value the browser sends.
- **Experience First.** Labels use the words staff would say, such as "Products editor", "list price", "price agreement", and "owner of record". Table names stay in this notes file.

## Open decisions

1. How a price agreement is keyed: account, item, sell unit, and currency, or something else.
2. Which agreement wins when two overlap, and how start and end dates work.
3. Quantity breaks, and whether promotions apply on top of agreements.
4. Tax and shipping rules for agreed prices.
5. Who in staff may create and edit agreements, and whether edits need approval.
6. Whether today's special prices were exported, and how each one maps to an account and a sell unit.
7. Whether the existing wholesale client prices fold into the new agreement model or stay separate.
8. Which data owner each kind of data has during the transition, and who keeps the change log.
9. The cutover window, freeze length, retirement window for the old site, and the rollback plan for orders and payments.
