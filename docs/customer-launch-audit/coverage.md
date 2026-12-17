# Original customer flow inventory

**[Current fixes, retest evidence and release checklist](retest.md)** · [Seven shopping guides](../customer-training/index.html) · [Scripts](../customer-training/scripts.md)

## Original findings at de973a1

The review used isolated Chromium sessions on desktop and in mobile layouts. The shared preview stopped drawing frames, so local Chromium supplied the screenshots and recordings. The primary builds ran in production mode against the project's configured development services on ports 3002 and 3000. These tests did not visit a live checkout or modify shared products, prices or customer orders.

The [61 route checks](evidence/routes.json) include both intended routes and old URLs. The [care-setting inventory](evidence/care-links.json) covers distinct shop targets extracted from the main content of all nine practice pages at a 390-pixel viewport. Repeated links to the same URL count once. The [WooCommerce comparison](evidence/permalinks.json) pairs working detail pages with old paths by matching slug. These sets overlap.

## Configured storefront

| Journey | What the browser demonstrated | Remaining risk |
| --- | --- | --- |
| Home, care settings and site navigation | Desktop menu, [mobile drawer](evidence/phone-menu.png) and Escape worked. A practice product opened in the shop. The shop logo returned to marketing. [Example](evidence/gauze-link.png) | The two headers change navigation, the cart count disappears on marketing and [dark mode resets](evidence/theme.txt). |
| Shop supplies, Browse catalog, How ordering works | All opened the shop catalog. [Mobile](evidence/small-catalog.png) | Empty first page and circular recovery. |
| Homepage, header and phone menu search | Enter sent the term to the shop. Spaces survived. One character triggered short-query guidance. [Exact code](evidence/mobile-sku.png) | No visible submit control on marketing, no direct exact-match shortcut, empty results and a blank refinement field. |
| Promotion, category and brand discovery | Dismissal survived reload. Department names and counts appeared. [Results](evidence/formcheck.txt) | Advertised offer, categories and plain catalog failed to show items. No populated production pagination test. |
| Product details and restricted products | Inspected title, image, SKU, price, quantity, subscription terms, and help. [Restricted example](evidence/small-rx.png) withheld the price and add action. | Verify multi-option and sold-out SKUs on a populated launch catalog. Test state-specific access and renewal with approved test practices. |
| One-time product and return to cart | Added two units at $4.05, reviewed $8.10, changed quantity and removed the item. [Cart](evidence/phone-cart.png) | The selling unit is unclear. Invalid quantities and large carts failed. |
| Larger orders | Two runs lost item nine. [Storage result](evidence/basket2.txt) | Test long names, mixed packs, repeated lines, concurrent tabs and bulk reorder after the fix. |
| Subscribe & Save | [The product](evidence/subscribe-phone.png) required agreement, showed a cadence selector and displayed a discounted monthly line in the [cart](evidence/subscribe-cart.png). | No recurring order was activated. Verify first payment, future price, renewal notice, change, failed renewal and cancellation. |
| Remove and clear | Remove emptied the last line. Cancel on Clear cart kept the line. Accept emptied it. | Zero in the edit field does not remove an item. |
| Sign-in and registration | Member Login opened Clerk. Protected account, welcome and checkout routes redirected to sign-in with the requested destination. [Registration](evidence/signup.png) reached [human verification](evidence/signup-state.png). | No real sign-in, OAuth, inbox delivery, password reset, account activation or post-authentication redirect was verified. |
| Quote, contact and individual supplies | Checked required fields. Added and removed quote rows. Opened quote from product, tested contact, pricing and self-pay. [Response](evidence/formcheck.txt) | HTTP 503. No staff delivery verified. |
| Credit application and policies | Required-field validation focused the first missing field. Added up to three trade references and removed one. [Form](evidence/credit-form.png) | Stopped before certification. Credit review and approval remain untested. Internal import notes are visible on policy pages. |

## Isolated rehearsals

The second pair of builds used the same shop and marketing components with the project's [demo seed](../../packages/backend/convex/seed.ts) in a disposable local backend. A separate test copy of the account UI used a simulated signed-in shopper and in-memory Convex functions. The test adapter translated synthetic document IDs to the format accepted by the order route. It never accessed an existing customer's account. These checks establish screen behavior with known data.

| Journey | Demonstrated | Still unverified |
| --- | --- | --- |
| Search and filters | A full code on marketing opened [one matching result](evidence/sample-search.png). A name worked on mobile. Shop suggestions supported Arrow Down and Enter. Changed to list view, applied a department and sorted by price. [Filter state](evidence/filtered.png) | Launch search data, larger result sets and variant selection |
| Quick add and save | [Add](evidence/quick-add.png) updated the badge. [Guest Save](evidence/save-guest.png) persisted after reload. The line survived a trip through marketing. | Carrying guest saves and the cart through real registration and across final hostnames |
| Practice signup and pricing | Opened the prescription branch, chose general supplies, [submitted a synthetic practice](evidence/welcome-products.png), searched for gauze, saved it and [requested pricing](evidence/pricing-sent.png). The product appeared [in review](evidence/product-list.png). | Real review emails, license uploads, domain matching, practice acceptance, rejection, resubmission and negotiated price approval |
| Personal history and repeat orders | Saw a previous WooCommerce order before practice setup. Searched by number. Opened invoice, used Buy again and [reordered all](evidence/bulk-reorder.png). | Actual identity linking, multi-line orders with retired items, print dialog and carrier links |
| Account maintenance | Opened the pending overview, orders, products, [membership](evidence/account-practice.png), team, [addresses](evidence/addresses.png), payments and auto-reorders on mobile. Saved a separate shipping address and confirmed it [after reload](evidence/changed-address.png). [Invitations](evidence/account-team.png) require approval. | Approved team invitations, roles, Clerk profile and security, card changes and address autofill in a payable checkout |
| Checkout | An imported order repriced at $13 for two items. Checkout with the processor deliberately absent showed [an unavailable message](evidence/checkout.png). | Real processor, final taxes and freight, payment eligibility, Net 30, invoice payment, mixed carts, confirmation, receipt, fulfillment, cancellation and refund |
| Service forms | Local [contact](evidence/contact-demo.png), [quote](evidence/quote-demo.png) and [insurance inquiries](evidence/individual-demo.png) produced references. [Contact receipt](evidence/contact-demo.png) said mail was disabled. | Email receipt, staff routing, duplicate handling and response time |

## Verification records

The shop test command passed, including 176 Vitest cases. The marketing checks passed. Eight targeted backend suites passed 97 tests. Five additional in-memory [email scenarios](evidence/returning.txt) documented how historical purchases appeared. The automated checks supplement the browser observations. They do not certify hosted services.

The six original guides used recorded browser actions and locally synthesized English narration. Each includes on-screen instructions, a WebVTT file and a timed transcript. The [extracted archive](evidence/offline-check.txt) passed the same player tests. The [media checks](evidence/checks.txt) cover full decoding, playback at two viewport widths, seeking and caption links. The player is a local HTML file with relative media links. Keep its directory together when sharing.

## Repeat the public checks

[The browser script](recheck.mjs) exercises the exact SKU, 75 legacy links on each local origin, a nine-product cart and three invalid quantities. Use a disposable backend. It writes server carts in an isolated browser, never submits an inquiry and stops short of checkout. The [baseline run](evidence/recheck-final.txt) failed six checks. The [new run](retest/regression.txt) passed the revised checks. A missing fixture or browser aborts the run.

With the standalone builds at ports 3002 and 3000, run `node docs/customer-launch-audit/recheck.mjs` from the project root. It uses Node, Chromium and Playwright Core. The audit used Playwright Core 1.66.0. To use a separate installation, set `PLAYWRIGHT_CORE` to its absolute `index.mjs` path and `CHROMIUM` to the browser executable. This script adds no package dependency to the app.

The updated search assertions require the expected detail page and matching SKU for all nine codes. The results heading can echo a query with zero matches. Counting that text as a hit would miss this failure. The cart check reopens the cart after every addition before counting its lines.
