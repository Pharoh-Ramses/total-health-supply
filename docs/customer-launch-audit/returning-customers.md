# WooCommerce transition rehearsal

**[Current fixes, retest evidence and release checklist](retest.md)** · [Seven shopping guides](../customer-training/index.html) · [Scripts](../customer-training/scripts.md)

## Original findings at de973a1

In the updated [email rehearsal](retest/history.txt), verification recovered the previously missing order. The account overview now shows purchase history first.

The best first screen for a returning buyer is their order history. In the local rehearsal, the customer's previous order was available before practice setup. The [account overview](evidence/first-account.png) gave the practice form top billing. The [Orders tab](evidence/woo-orders.png) already had the receipt.

## MOVE-01 · Keep old links useful

The [June 18 export count](evidence/old-links.txt) covers 68,522 published product rows with old links under `/shop/`. The browser test paired 75 of those rows by matching the slug to a working detail page linked from a practice page. All 75 new pages opened. All 75 original paths returned 404 on both standalone apps. This is a targeted sample. The [path pairs](evidence/permalinks.json) include every test result. They do not establish the behavior of the production host or every exported URL.

For example, an old receipt for SKU `DUK 6412` points to `/shop/wound-care/gauze/sponges/dukal-woven-cotton-gauze-spongescs-4/`. The old path failed on [marketing](evidence/old-marketing.png) and [the shop](evidence/old-shop.png). The [current item](evidence/gauze-desktop.png) opens at `/products/dukal-woven-cotton-gauze-spongescs-4`.

| Entry point | Observed locally | Intended destination |
| --- | --- | --- |
| Exported product link | 404 in both apps | Match the export ID or SKU to the current product and variant. For retired items, say what changed and offer a replacement or help. |
| `/shop/` | Shop opens Products. Standalone marketing returns 404. | Catalog on the chosen public host |
| `/product-category/gloves-2/` | 404 in both apps | Current department with matching products |
| `/?s=nitrile&post_type=product` | Home or unfiltered Products | Shop search with the original query |
| `/my-account/`, `/my-account/orders/` | 404 in both apps | Account or Orders, preserving the destination through sign-in |
| `/my-account/lost-password/` | 404 in both apps | New sign-in help with steps for returning customers |
| `/cart/`, `/checkout/` | Shop opens the cart or sign-in. Standalone marketing returns 404. | Correct shop route on the launch host. Explain how to rebuild an old cart if it cannot be recovered. |

Generate a mapping from the export and current catalog. Check for duplicate slugs and merged variants before enabling permanent redirects. Replay the [matched paths](evidence/permalinks.json) and the [route sample](evidence/routes.json) against the public hostname. Check the final item code as well as the response. The shared [routing rules](../../packages/site-routing/src/public-site.ts) cover the shop root. An external redirect layer may change these results.

## P1 · MOVE-02 · Give returning buyers a clear first step

[Sign-in](evidence/signin.png) offers Google or email and a link to sign up. It does not explain what to do with an old account. [Sign-up](../../apps/web/app/%28site%29/sign-up/%5B%5B...sign-up%5D%5D/page.tsx) forces the welcome route. A new login started at checkout can therefore lead into practice setup. The full Clerk handoff needs a real test. Avoid promising that old passwords or saved cards transferred.

Suggested customer copy for the sign-in page, subject to launch verification.

> **Ordered with us before?**
>
> Use the email address on your last Total Health Supply receipt. After you verify it, open **Orders** to look for previous purchases. If you're missing an order or your email has changed, contact customer care with your order number. Never send your password or payment details.

Give returning buyers a visible **Find previous orders** link. After sign-in, keep their original destination and cart. If personal orders exist, show the latest receipt and **Buy again** above practice setup. Explain which benefits require approval. The empty-cart **Buy again** link currently targets `/account/products`, even though the copy refers to order history. Send it to **Orders** or rename it **Saved products**. Direct people buying for themselves to **Individual supplies** before requiring practice credentials.

## P1 · MOVE-03 · Verify before linking history

The browser rehearsal used the real account screens with a synthetic identity and order 74001. The in-memory backend imported two packs of gauze at $6.50 each. Before a practice application, **Orders** showed $13.00. Searching for [74001](evidence/woo-filtered.png) found the order. The [invoice](evidence/invoice.png) matched. [Buy again](evidence/buy-again.png) restored two units. Reordering the full purchase into that cart increased the combined quantity to four. Show that change explicitly to prevent accidental double orders.

Separate in-memory checks called the customer and order queries with synthetic email states. [Results](evidence/returning.txt) are distinct from the browser walkthrough.

| First customer lookup | History at first lookup | After another lookup with a verified email |
| --- | --- | --- |
| Matching verified email | 74001 | 74001 |
| Matching address with different capitalization | 74001 | 74001 |
| Matching verified email for a guest purchase | 74001 | 74001 |
| Changed email | Empty | Empty |
| Matching email initially unverified | Empty | Still empty after verification |

[Customer matching](../../packages/backend/convex/commerce.ts) looks for an existing sign-in ID first. Only when that lookup misses can a verified email pick up an unlinked customer. If the app creates a separate profile too early, later verification alone may leave the previous order behind. Whether a real customer can reach that sequence depends on the launch identity configuration.

Require a verified address before claiming imported purchases. If a verified customer has a second empty profile, reconcile only after checking ownership and any practice associations. Preserve existing sign-in bindings. Route ambiguous or shared addresses to customer care. Do not expose a different practice's history.

## Cutover rehearsal

1. Use a staging copy with a known old receipt, a guest order, a changed email, a shared purchasing address and a buyer with multiple previous orders. Include a retired SKU and one with a changed pack size.
2. Start at an old link in a clean browser. Verify email sign-in, registration, password recovery and Google for the same email. Check which email and verification claim the backend receives. Repeat with the checkout cart populated.
3. Check order numbers, dates, totals, refunds, addresses, line quantities and invoices against the source. Confirm that other customers' orders stay private. Verify the recovery process for missing orders.
4. Reorder one line and then a full order into an existing cart. Show any skipped or discontinued items and current prices. Check the pack, quantity and variant after refresh and after sign-in.
5. Test a realistic large cart on the final host. Reopen it in a new tab and return through marketing. Resolve pricing, shipping and payment eligibility before asking for payment.
6. Use a test processor to exercise approval, decline, retry, duplicate submission, receipt, customer order view, cancellation and refund. Reconcile each with staff records. Send no customer invitation until the core paths pass.
