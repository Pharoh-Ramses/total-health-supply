# Customer launch review

**[Current fixes, retest evidence and release checklist](retest.md)** · [Product illustrations](product-illustrations.md) · [Seven shopping guides](../customer-training/index.html) · [Scripts](../customer-training/scripts.md)

## Original findings at de973a1

The initial audit found cart loss, inconsistent quantities, empty discovery pages, broken legacy links and missing form configuration. Those results describe the original build. The linked retest separates the fixes verified locally from the checks that still require a release environment.

Checked December 16 and 17, 2026, at revision `de973a1`. These are results for the local standalone builds with the project's configured development services. The cart defects reproduced on the local app. The catalog, old URLs and intake results depend on the deployment. Hosted DNS, production data, edge redirects, real sign-up, account linking through Clerk, email delivery and payment readiness remain unverified. All signed-in screens used a simulated identity. The original audit left the storefront and shared catalog unchanged.

[Open the seven shopping guides](../customer-training/index.html) · [Read the scripts](../customer-training/scripts.md) · [Read the WooCommerce rehearsal and cutover checks](returning-customers.md) · [Review the complete flow inventory](coverage.md)

## Original release criteria

The browser ran against marketing at `localhost:3002` and the shop at `localhost:3000`. The old-link sample includes 75 working products linked from practice pages with matching WooCommerce slugs. [Repeat the public checks](coverage.md#repeat-the-public-checks).

| Priority | Customer impact | Evidence | Close the issue when |
| --- | --- | --- | --- |
| P0 · CART-01 | A clinic can miss an item it believes it ordered. | [Ninth add](evidence/basket2.txt) · [Reloaded cart](evidence/basket-reload.png) | All accepted lines survive reload, sign-in and checkout review, including long names and bulk reorders. |
| P0 · CART-02 | The field can show zero while the order summary prices one unit. Fractional quantities persist. | [Zero](evidence/quantity-0.png) · [Fraction](evidence/quantity-2.5.png) · [Reload results](evidence/quantity.txt) | Input, badge, cart, checkout and invoice always agree on a valid integer quantity. |
| P0 · FIND-01 | Development search, departments and the sale lead to empty results. | [Care-setting destinations](evidence/care-links.json) · [Sale](evidence/sale.png) | The launch catalog passes name, exact SKU, category, brand, promotion and old-link checks against the same published items. |
| P0 · MOVE-01 | Both local apps return 404 for the tested old product and account paths. | [75 matched paths](evidence/permalinks.json) · [Account](evidence/my-account.png) | The launch host routes old links to the equivalent destination, with a recovery path for discontinued items. |
| P0 · HELP-01 | Customers cannot send a pricing request, personal supply inquiry or support message in this configuration. | [Quote](evidence/pricing-503.png) · [Individual](evidence/self-pay-503.png) · [Contact](evidence/contact-503.png) | A test reference reaches the intended staff queue once and the promised notification arrives. |
| Release check · PAY-01 | A paid order has yet to be demonstrated. | [No-processor checkout](evidence/checkout.png) | A controlled purchase, declined card, retry, cancellation and refund reconcile with the customer account, receipt and fulfillment. |

P0 marks a release blocker or a configuration that needs proof on the candidate deployment. P1 marks a conversion risk to resolve before inviting existing customers. P2 marks a usability improvement. These IDs identify the original findings.

## Cart and checkout

### CART-01 · The browser rejected an addition the shop confirmed

Start with an empty Chromium session. Add one of each SKU in the [recorded sequence](evidence/basket2.txt). The [ninth product](evidence/basket-retry.png) was `366704`. The page announced it was added. The badge stayed at eight and [reload showed eight lines](evidence/basket-reload.png). Chromium reported `NameValuePairExceedsMaxSize`. The failure repeated with a fresh cart. The limit depends on the length of the saved data. Eight is not a safe limit.

[Cart storage](../../apps/web/lib/cart/store.ts) serializes the whole cart into one cookie, including product names and slugs. [The add action](../../apps/web/app/actions/cart.ts) reports success from the proposed list. Store the cart server-side with a short opaque identifier in the browser. Return the persisted count. Preserve the previous cart if a write fails, identify the item that failed, and offer a retry. Check a long multi-SKU order and a reorder into a nonempty cart.

### CART-02 · Editing bypasses the add limit

On a phone-sized screen, put a box of Dukal gauze in the cart. Enter zero and move focus away. The number stays at zero while the heading and subtotal show one at $4.05. Reload changes the field to one. Entering 2.5 produces a $10.13 subtotal and survives reload. [1,000 units](evidence/quantity-1000.png) also survive. No charge occurred.

[The row](../../apps/web/components/cart/cart-line-item-row.tsx) uses an uncontrolled field and changes the value on blur. [The update action](../../apps/web/app/actions/cart.ts) lacks the integer and range checks used by Add. Apply the same validation to edits and merged quantities. Keep the last valid value, show an inline instruction, and let **Remove** handle deletion. Commit on Enter as well as blur. Test immediate checkout while an edit is saving.

### P1 · Cost and commitment need clearer labels

- **PACK-01.** The [product](evidence/gauze-desktop.png) says box of 50. The [cart](evidence/phone-cart.png) says "Selling unit unconfirmed." Resolve the unit against the SKU. Repeat it on the quantity control, invoice and reorder. A buyer should know whether two means two boxes or two sponges.
- **PAY-02.** The cart says shipping is arranged after ordering. Checkout calls the subtotal "Due today." Explain when the freight amount becomes known, who pays it and how the buyer agrees to any additional amount. Put a working contact link beside the unavailable-payment message.
- **PAY-03.** In the sample account, the credit explanation conflicts with public guidance. [How ordering works](evidence/how-ordering-works.png) says nothing ships before payment. [Account payment methods](evidence/account-payments.png) describes immediate shipping with approved Net 30 terms. Confirm the policy and state the exception wherever a customer chooses a payment method.
- **REPEAT-01.** In the [monthly example](evidence/subscribe-cart.png), the subtotal already uses $3.85 instead of $4.05. The extra negative $0.20 line reads like a second deduction. Label it "You saved $0.20" or show the undiscounted subtotal first. The product advertises cancellation or pause. The [sample account](evidence/account-auto-reorders.png) had no scheduling service. Verify recurring consent, next date, changes, pause and cancellation before promoting subscriptions.

## Discovery and handoffs

### FIND-01 · The catalog contradicts working product pages

1. On marketing, choose **Care settings**, **Urgent care**, then the [Dukal gauze link](evidence/gauze-link.png) under Wound care & dressings. The product opens at $4.05 with SKU `DUK 6412`.
2. Search the [marketing homepage](evidence/home.png) for that exact code. The query survives the handoff to the shop. [The results page shows zero matches](evidence/mobile-sku.png). A [direct shop search](evidence/actual-query.png) also failed, as did gloves, gauze and the advertised sale. The [homepage counters](evidence/stats.png) displayed zero SKUs and zero brands.
3. Open [Departments](evidence/departments.png) and choose Gloves. Its count is 741, yet the [category](evidence/gloves.png) shows zero products. The [unfiltered catalog](evidence/catalog.png) shows counts alongside an empty list. **Go to the first page** returns to that same empty page.
4. Across the nine practice pages, the browser loaded 121 distinct shop destinations. Each of 92 product links opened a detail page. All 26 category destinations, both search destinations and the catalog showed empty states. The [destination list](evidence/care-links.json) records the referring pages and the result. A successful HTTP response alone would miss this.

The [same public app code](evidence/source-check.txt) returned a [matching demo SKU](evidence/sample-search.png) on the isolated demo catalog. Inspect the launch data before changing search ranking. [The catalog backend](../../packages/backend/convex/lib/catalog.ts) can fall back to an individual listing for product details, while grouped search reads storefront products. Facet counts have a separate path. Compare active listings, grouped records, search results and counts for the affected SKUs. Check the state of [product grouping](../../packages/backend/convex/migrations.ts) on a copy. The precise data fault is unconfirmed. No shared migration ran.

### P1 · Make the next action clear

- **SEARCH-02.** The [marketing search form](../../apps/marketing/components/shop-search-form.tsx) has no visible submit button. Enter sends a results query even for a full code. A shopper who types a single character only learns about the minimum on the next site. Add a labeled search button, explain the minimum in place, and retain the text in the shop input. For a single exact, orderable SKU, open the correct product and selected option. Keep a results list for ambiguous names. Offer a quote or help when a real search has no matches.
- **PROMO-01.** The [default announcement](../../apps/marketing/lib/content/homepage-defaults.ts) advertises $12.85 for gloves and links to a general search. The configured search returned nothing. The demo price differs. Tie the banner to a live offer and specific item, and hide it if either is unavailable. Dismissing it did persist on reload.
- **QUOTE-01.** Selecting **request a quote** from the Dukal page opened an empty product context and first line. [Browser results](evidence/formcheck.txt) show the bare destination. Carry the SKU, selected variant, pack and quantity into one editable line. A buyer should not have to go back for the code.
- **NAV-01.** [The shop](evidence/cart-1.png) shows the item count. [Marketing](evidence/cart-marketing.png) shows an unnumbered cart and generic account links even after shopping. Returning to the shop retained the cart in this test. Label the destination consistently and show the same count where the deployment permits it. I switched [marketing to dark mode](evidence/small-menu.png), then opened [the shop in light mode](evidence/small-catalog.png).
- **CONTENT-01.** [Privacy](evidence/privacy-policy.png), [credit terms](evidence/credit-program-terms-and-conditions.png) and [fulfillment](evidence/fulfillment-policy-page.png) expose "Imported from the existing policy page for editorial review." Remove the [import note](../../apps/marketing/lib/cms/import-plan.ts) and verify the published copies. Use "Shipping and returns" consistently in navigation.
- **P2 · LANGUAGE-01.** On [Contact](evidence/3002_contact.png), replace "B2B" and "B2C" with "For a practice" and "For myself or someone I care for." Rename "My Order Guide" to match its account destination. The two headers use different navigation, so an explicit label for returning to the shop matters.

### P1 · PHOTO-01 · Missing photos make similar packs harder to distinguish

The [follow-up check](evidence/photos.json) revisited 25 detail pages flagged for an absent or failed image and three pages without an add action. Of the 25, [24 showed a placeholder](evidence/no-photo.png) and the [Clarity test strip](evidence/missing-image.png) returned [HTTP 404 for its image](evidence/proof.txt). Prioritize photos for items linked from practice pages. Display the verified selling unit and dimensions in text even when an image fails. The three pages without Add were [restricted products](evidence/small-rx.png) and correctly explained their access requirement.

## Support and intake

**HELP-01.** The configured Contact, Request pricing and Self Pay forms accepted valid synthetic fields but returned HTTP 503. The error retained the contact details. No success was claimed. [Intake configuration](../../apps/marketing/lib/intake-server.ts) requires an allowed origin, network identity, intake site and matching server credentials. The local configuration lacks the required setup. Credit uses the same intake route, but the audit stopped before certification.

On the isolated local service the three equivalent submissions returned references, with [email explicitly disabled](evidence/contact-demo.png). That proves local receipt only. Configure the launch origins and notification service. Have customer care verify a test entry in the intended queue, the email, retries and deduplication. During downtime, preserve the form and put the phone number and email in the error. Avoid internal configuration language in customer confirmations.

## Updated training

The [current lessons](../customer-training/index.html) show the revised practice handoff, cart, exact item search, invoices, reordering, addresses and pricing requests in a training storefront. No lesson promises successful account activation, terms approval, recurring billing or payment.
