# Run the THS warehouse workspace

The WMS manages the THS website catalog, actual warehouse stock, incoming deliveries, and customer orders. QuickBooks receives explicitly configured quantity adjustments. Staff create and print labels in ShipStation.

## Train warehouse staff

Sign in to the WMS and select **Training** in the sidebar or mobile menu. Choose **Inventory management** or **Order management**, then select a lesson. Press play or select a line in the transcript to jump to that step. Select **Back to WMS** to return to the warehouse. The videos use sample data. Practice in a training warehouse only.

Maya calls from Northside Clinic. She needs three boxes of gloves and eight packs of gauze for a new exam room. Start with [Find free stock](https://wms.totalhealth.supply/training?lesson=01-find-stock) to see what you can promise. Then [create her order](https://wms.totalhealth.supply/training?lesson=01-manual-order) and follow the missing box through [Receiving](https://wms.totalhealth.supply/training?lesson=02-receive-delivery).

### Inventory management

For offline playback, unzip the inventory training download and open `index.html` in a browser. Keep the extracted files together.

| Task | What to check |
| --- | --- |
| [Find free stock](https://wms.totalhealth.supply/training?lesson=01-find-stock) | Match the SKU and pack size. Subtract reserved units from on hand. If a search covers only part of a stock view, use **All products** and search by **SKU**. |
| [Receive a delivery](https://wms.totalhealth.supply/training?lesson=02-receive-delivery) | Check **Delivery history** for the supplier reference first. Enter only the units that arrived. Use plain whole numbers without thousands separators when you paste quantities. |
| [Correct a receipt](https://wms.totalhealth.supply/training?lesson=03-correct-receipt) | Check **Correction history** and the net received for the SKU. Enter the signed difference. If the receipt accounts for 10 packs and only 8 arrived, enter `-2`. |
| [Record a physical count](https://wms.totalhealth.supply/training?lesson=04-physical-count) | Select **Counted on hand** before counting. Include units set aside for orders that have yet to leave. If stock changes, select **Start over**, check **Stock history**, and recount. |

If the count falls below reservations, stop and recount. Report a confirmed shortage to your lead with the SKU, pack size, physical count, reserved quantity, and related order or receipt. Leave reservations intact.

If a save stops before confirmation, check the history for that task. A blocked QuickBooks update can leave the warehouse change in place. Report the posting issue separately.

### Order management

For offline playback, unzip the order training download and open `index.html` in a browser. Keep the extracted files together.

Use **Orders** and select **Fulfillment**. The **WooCommerce** list shows imported sales history. Check **All** and the held orders on **Overview** before entering a missing order.

| Task | What to check |
| --- | --- |
| [Create a manual order](https://wms.totalhealth.supply/training?lesson=01-manual-order) | Match the storefront, original reference, and destination. Search by product name or SKU, check the pack size, and select the product. Enter the quantity in that row. If the reference already exists, open the original and compare the details. |
| [Check payment and stock](https://wms.totalhealth.supply/training?lesson=02-payment-stock) | Verify the funds outside the WMS before you record payment evidence. Compare **Ordered**, **Reserved**, and **Awaiting stock**. Check **Purchasing** for the shortage. |
| [Dispatch an order](https://wms.totalhealth.supply/training?lesson=03-dispatch-order) | Match the ShipStation reference, label, and tracking number to the parcel. Select **Mark dispatched** when the goods leave. Check for **dispatched** before retrying. |
| [Cancel an order](https://wms.totalhealth.supply/training?lesson=04-cancel-order) | Stop the parcel first. If ShipStation has the shipment, void it and any label there. Record the void evidence in the WMS. Verify **cancelled**. Handle any refund separately. |

For Maya's order, search for **gloves** and select **Nitrile exam gloves, 300/box**. The WMS fills in the SKU. Enter **3** for three boxes. Press **Enter** to search again, choose **Gauze sponges 4x4, 100/pack**, and enter **8**. To change a quantity, edit the existing row. To replace a product, select **Remove** and search again.

If the gloves row shows **Short by 1**, keep the three boxes Maya requested. Select **Create unpaid order**, then **Open created order**. Check **Reserved** and **Awaiting stock** on each row before you promise a ship date. An unpaid order can reserve stock.

If a payment or shipment has an uncertain outcome, check with your lead before retrying. A request to cancel can leave stock reserved while the order waits for a void.

## Work each day

1. Open Overview. Resolve held website checkouts and order exceptions before retrying integration jobs.
2. Open Products to create a draft or edit a product. Save details, price, categories, and a photo. Set the product to Active with a retail price above zero to list it on the website. Setting the price to zero or returning the product to Draft hides it while preserving its SKU and history. Archive also hides it from the default product list.
3. Confirm a QuickBooks item mapping separately from product copy. Verify the item in the currently connected company's saved read. An old company's mapping cannot post into a different company.
4. Open Receiving when a supplier delivery arrives. Enter a unique delivery reference and lines, preview the quantities, then confirm once. Reusing the same reference and contents returns the original receipt. Different contents under that reference are rejected.
5. Receive partial deliveries as separate receipts. Received stock covers the oldest waiting paid or Net 30 order first. Purchasing shows the remaining quantities.
6. Open Inventory to inspect on-hand, reserved, and available stock. Record physical count corrections with a reason. A count cannot fall below reservations.
7. Work fully reserved orders that are paid or on Net 30 terms in Orders. Missing weights block a ShipStation send. Fixing a product weight updates affected open orders. Inspect the send status and retry when appropriate.
8. Print the label in ShipStation. A label records tracking but does not consume stock. Select Mark dispatched when the goods leave. Dispatch consumes reserved stock once.

Receipt corrections need their own unique correction reference. Reuse that reference after an interrupted request. The same reference and contents replay the original result. A conflicting reuse is refused. The original receipt remains unchanged. A correction cannot remove more units than the receipt still accounts for on that SKU. Older entries without a saved movement reference appear as **Earlier correction**.

An unpaid order can reserve stock. Only Net 30 orders can start purchasing or shipping before payment. Record payment evidence once the funds clear.

## Configure server connections before deployment

The new write paths fail closed if their server-only bearer is absent or wrong. Deploying only one side of this boundary interrupts writes.

- Set `WMS_COMMAND_BEARER` on the WMS server and Convex with the same secret value.
- Set a different `STOREFRONT_COMMAND_BEARER` on the website server and Convex with the same secret value.
- Set `NEXT_PUBLIC_CONVEX_URL` on both Next applications. Set `NEXT_PUBLIC_CONVEX_SITE_URL` on the WMS server. The website uses `CONVEX_SITE_URL` when supplied, or derives the HTTP site address from its `*.convex.cloud` client address.
- Retain the existing Clerk admin-organization setup. Every WMS server action checks membership through `requireWmsAccess`.
- Retain the QuickBooks client credentials and environment on the WMS server and Convex. Existing saved reads stay comparison evidence. They never overwrite warehouse stock.
- Set `SHIPSTATION_API_KEY` and `SHIPSTATION_WAREHOUSE_ID` on Convex. `SHIPSTATION_STORE_ID` is optional. Retain the authenticated ShipStation webhook setup on the website.
- Set `WOO_STORE_URL`, `WOO_CONSUMER_KEY`, and `WOO_CONSUMER_SECRET` on Convex. A read-only WooCommerce REST key is enough.
- Set `WOO_WEBHOOK_SECRET` on Convex to the secret of the WooCommerce product and order webhooks.
- Set `CONVEX_DEPLOY_KEY` on the WMS Vercel project for Production only, to a deploy key for the production Convex deployment. A production WMS build runs `apps/wms/scripts/vercel-build.sh`, which deploys the Convex backend and builds the WMS in one step, so new screens never go live before the functions they call. A production build without the key fails. Preview builds only build the WMS and never deploy Convex.
- Set `WMS_URL` on Convex to the base address of the WMS, for example `https://wms.totalhealth.supply`. Form submission notices link to `<WMS_URL>/intake/<reference>`. Without it, notices go out with no link. Staff choose who receives each form's notices at **Settings > Form settings** in the WMS. Until a form is saved there, its notices go to `CONTACT_EMAIL_TO`.
- Set `SCHEDULED_SYNC=on` on exactly one Convex deployment, the one staff use. Only that deployment syncs WooCommerce and reads QuickBooks on a schedule. A second deployment that shares the QuickBooks connection would rotate its tokens.

## Who can read Convex

Every public Convex function belongs to one access class in `packages/backend/access.ts`, and its builder in `convex/lib/access.ts` enforces it. `convex/access.test.ts` fails when a public function is missing from that list or built with a bare `query` or `mutation`.

- **public**: the storefront catalog, categories, and promotions. Anyone can call them.
- **shopper**: a customer's own record and orders. The shopper is the Clerk token's subject, never an argument.
- **staff**: everything else, including the merchandising writes behind `/manage` on the website. The Clerk token's `org_slug` must equal `WMS_ADMIN_ORG_SLUG` on that Convex deployment.

Convex trusts one Clerk instance per deployment. Production Convex (`resolute-impala-418`) trusts the live instance and dev Convex (`cheerful-crow-480`) trusts the test instance. Never point production at the test instance, because anyone can create an `admin` organization there.

| Convex env var | Production `resolute-impala-418` | Dev `cheerful-crow-480` |
| --- | --- | --- |
| `CLERK_JWT_ISSUER_DOMAIN` | `https://clerk.totalhealth.supply` | `https://hopeful-gelding-3668.clerk.accounts.dev` |
| `WMS_ADMIN_ORG_SLUG` | `admin` | `admin` |

Each Clerk instance needs a JWT template named `convex` with audience `convex`, the active organization's `org_id`, `org_slug`, and `org_role`, and the user's `email` and `email_verified`. A shopper's first sign-in claims the imported WooCommerce customer with that email only when `email_verified` is true, so a returning Woo buyer keeps their client's prices and nobody takes over a customer with an email they do not own. Create or update it with that instance's secret key. The script is idempotent.

```sh
CLERK_SECRET_KEY=sk_... bun packages/backend/scripts/clerk-convex-template.ts
```

The WMS and the website `/manage` screens send that token through `ConvexProviderWithClerk`. The website's account pages send it from the server. Without the template, the WMS shows "Convex did not accept this sign-in" and shoppers see no orders.

A Next app must use a Clerk instance and a Convex deployment that trust each other. Local development uses the test Clerk keys, so local `.env.local` files must point `NEXT_PUBLIC_CONVEX_URL` at `https://cheerful-crow-480.convex.cloud` and `NEXT_PUBLIC_CONVEX_SITE_URL` at `https://cheerful-crow-480.convex.site`. Test Clerk keys against production Convex cannot read anything.

Provision secrets through the deployment's secret settings. Do not put values in this document or commit them. No deployment or production configuration was changed during implementation.

## Keep the catalog and QuickBooks read current

Products shows the WooCommerce catalog sync. WooCommerce webhooks apply a product change within seconds. Because WooCommerce never resends a missed delivery, changes also sync every hour, and the whole catalog syncs daily at 10:00 UTC. **Sync changes** and **Full sync** start a run now. A changes run re-reads the 10 minutes before the last success and misses an edit made only to a variation. The daily full run catches it. If a run stops responding for 15 minutes, the panel says so and the next run replaces it.

- A new WooCommerce product becomes an active SKU and is listed on the THS site at the WooCommerce price when that price is above zero.
- An existing product takes the WooCommerce price, categories, and listed state on every sync. Its title, description, brand, class, and categories follow WooCommerce only until staff change it in the WMS. An edit, a photo, an archive, or a restore counts as a change. Its image and THS price never change.
- A product that WooCommerce hides, unpublishes, trashes, or leaves without a price shows "not on WooCommerce" in Products. It is not archived or hidden automatically. A product deleted permanently in WooCommerce is never seen again, so it keeps its last state.
- A product under an existing SKU string merges into it when the titles match. Otherwise it gets its own `SKU__id`, as the catalog import did.

Every WooCommerce order is copied into the WMS as a storefront order with its lines, so a product's page can show what it sold. Order changes sync every hour and every order syncs daily at 10:30 UTC. An order webhook applies a change within seconds, and an order deleted in WooCommerce stays here as Deleted. Imported orders never reserve or move stock, never become fulfillment orders, and never send to ShipStation or QuickBooks. Completed, Processing, and On hold orders count as sales. Failed, Cancelled, Refunded, Pending payment, and Deleted orders do not.

Inventory shows the QuickBooks read. It runs every hour, and **Read QuickBooks now** starts one. A complete read becomes the saved read that **Compare with warehouse stock** uses. A read that stops part way leaves the previous saved read in place.

### Connect the WooCommerce webhooks

In WooCommerce, open **Settings > Advanced > Webhooks** and add one webhook for each topic: **Product created**, **Product updated**, **Product deleted**, **Product restored**, **Order created**, **Order updated**, **Order deleted**, and **Order restored**. Give each one these settings:

- **Status**: Active.
- **Delivery URL**: `https://<deployment>.convex.site/woo/webhook`, with the `.convex.site` host of the Convex deployment staff use.
- **Secret**: the same value as `WOO_WEBHOOK_SECRET` on that deployment.
- **API version**: WP REST API Integration v3.

Set `WOO_WEBHOOK_SECRET` before you save the webhooks. WooCommerce turns a webhook off after several failed deliveries, and a delivery without a matching secret fails. If a webhook shows as disabled, set it back to Active. Products shows when the last change arrived.

## Enable QuickBooks posting deliberately

1. Connect the intended QuickBooks company and read its inventory.
2. Confirm product item mappings for that company and environment.
3. Confirm the quantity-posting policy and adjustment account with the person responsible for accounting. Vendor bills and sales transactions may already change quantity. Do not post the same business effect twice.
4. Verify InventoryAdjustment requests and request-ID replay in a sandbox before enabling production delivery.
5. Save the posting policy in Settings. Choose separately whether receipts, manual corrections, and dispatches post or are accounted elsewhere.
6. Review historical blocked jobs before releasing them individually. Configuring a policy does not silently post the backlog.

A warehouse receipt commits even when posting is unconfigured. Its job stays blocked and visible. An attempted adjustment freezes the company, mapped IDs, signed deltas, request body, and request ID. Unclear responses retry the same request identity. Three attempts or one hour without confirmation stops automatic sends and requires review, including expired worker leases.

Search QuickBooks for the job's document number before resolving an unclear outcome. Record the existing transaction if found. Authorize a new request identity only after confirming the adjustment is absent. QuickBooks posting has not been verified against a real sandbox or production company in this implementation.

The adapter uses Intuit's [InventoryAdjustment resource](https://developer.intuit.com/app/developer/qbo/docs/api/accounting/all-entities/inventoryadjustment) and the [documented request-ID behavior](https://static.developer.intuit.com/output_html/qbo/docs/learn/learn-basic-field-definitions.html). Intuit's [published Postman request](https://www.postman.com/intuit-developer/intuit-developer-quickbooks-online-accounting-api/request/4884662-fec545c4-dc8f-47c5-886b-34eaa1f7446a) identifies the REST endpoint. Inventory adjustments do not create vendor bills or customer invoices.

## Review legacy data before enabling totals

No live backfill runs automatically. Overview shows totals as uninitialized instead of counting the first page. All orders remain accessible in All. Queue-filtered legacy lists require the backfill.

Use the internal `migrations.backfillQueues` mutation in a safe environment first. For each phase `orders`, `tasks`, and `checkouts`, start with `dryRun: true` and `cursor: null`. Follow `continueCursor` until `isDone` and inspect every tally. The report does not change stock or send integrations.

After approving the report for the target deployment, repeat each phase with `dryRun: false`. Then run `migrations.finishBackfill` with `dryRun: false`. Do not run this production data change as part of a routine code deployment.

Existing warehouse levels remain the operational baseline. Existing `qbOnHand` values are legacy evidence and no longer allocate orders. Run `migrations.backfillOrderLines` the same way, dry run first, to give Square checkouts recorded before order lines existed their lines. WooCommerce orders get theirs from the order sync.

Missing fulfillment links on paid checkouts can be recovered from Overview. Recovery attaches an existing matching fulfillment instead of reserving twice.

## Verify locally

Run from the repository root.

```sh
bun run --cwd packages/backend lint
bun run --cwd packages/backend test
bun run --cwd packages/backend verify:fulfillment
bunx tsc --project packages/backend/verification/tsconfig.json --noEmit
python3 packages/backend/verification/prove_checker.py
bun run --cwd apps/wms lint
bun run --cwd apps/wms test
bun run --cwd apps/wms build
bunx tsc --noEmit --project apps/web/tsconfig.json
bun run --cwd apps/web test
```

The source-mutation proof temporarily changes the stock and fulfillment handlers and restores their exact bytes. Run it alone, without another source editor or backend test process. See the project verification skill for bounds and exclusions.

A successful local build does not verify deployed authentication, live accounting, ShipStation configuration, or staff browser behavior.
