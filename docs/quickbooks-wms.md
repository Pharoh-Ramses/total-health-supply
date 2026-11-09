# Connect QuickBooks and compare inventory

The WMS connects one QuickBooks company to the signed-in warehouse admin org. It stores the OAuth tokens in Convex, refreshes them, reads `CompanyInfo`, and reads every `Item` to compare QuickBooks on-hand with actual on-hand. It does not import items or change warehouse stock, `qbOnHand`, `qboItemId`, invoices, bills, or purchases. It sends Intuit only GET requests and the OAuth token requests.

A live connection is not finished until you approve a company on Intuit's screen.

## Pick the environment on both sides

`INTUIT_ENVIRONMENT` picks the Intuit keys. Each runtime reads only the pair for its environment.

| `INTUIT_ENVIRONMENT` | Keys read | Intuit company |
| --- | --- | --- |
| unset or `sandbox` | `INTUIT_DEV_CLIENT_ID`, `INTUIT_DEV_CLIENT_SECRET` | an Intuit sandbox test company |
| `production` | `INTUIT_PROD_CLIENT_ID`, `INTUIT_PROD_CLIENT_SECRET` | your real company |

Production keys alone never select production. Any other value, such as `Production` or `prod`, stops the QuickBooks page with a settings problem.

Set the same environment and the same pair in two places. The first is the WMS env: `apps/wms/.env.local` locally, or the Vercel project for the deployed WMS. The second is the Convex deployment that `NEXT_PUBLIC_CONVEX_SITE_URL` points at. From `packages/backend`, set each Convex value with `npx convex env set NAME`. This repo does not run those commands for you. If a name is missing, the QuickBooks page lists the missing names and never shows a value.

`NEXT_PUBLIC_CONVEX_SITE_URL` is the Convex host that ends in `.convex.site`. That host serves the bridge. The `.convex.cloud` host does not.

If the two sides use different pairs, the page says that Convex rejected the WMS signature. If they use the same pair but different environments, the page names both environments. The app never copies one side onto the other.

## Run against a sandbox company

1. In the Intuit app's Development settings, add this redirect URI with no trailing slash: `http://localhost:3001/api/quickbooks/callback`. See [Set a redirect URI](https://developer.intuit.com/app/developer/qbo/docs/develop/authentication-and-authorization/set-redirect-uri).
2. Leave `INTUIT_ENVIRONMENT` and `INTUIT_REDIRECT_URI` unset in `apps/wms/.env.local`. The WMS then uses the localhost callback.
3. Set `INTUIT_DEV_CLIENT_ID` and `INTUIT_DEV_CLIENT_SECRET` in the WMS env and on the Convex deployment.
4. From `packages/backend`, run `bun run dev` so the Convex functions load into that deployment.
5. From `apps/wms`, run `bun run dev` and open `http://localhost:3001/quickbooks`.
6. Press **Connect** and approve one sandbox company.

## Run against your real company

Production needs an https callback that Intuit has registered. Intuit's [OAuth 2.0](https://developer.intuit.com/app/developer/qbo/docs/develop/authentication-and-authorization/oauth-2.0) and [Scopes](https://developer.intuit.com/app/developer/qbo/docs/learn/scopes) pages describe the flow. The WMS asks for the accounting scope only.

1. In the Intuit app's Production settings, add this exact redirect URI: `https://total-health-supply-wms.vercel.app/api/quickbooks/callback`.
2. In the deployed WMS env, set `INTUIT_ENVIRONMENT=production`, `INTUIT_PROD_CLIENT_ID`, `INTUIT_PROD_CLIENT_SECRET`, and `INTUIT_REDIRECT_URI=https://total-health-supply-wms.vercel.app/api/quickbooks/callback`.
3. On the Convex deployment that this WMS uses, set `INTUIT_ENVIRONMENT=production` and the same `INTUIT_PROD_CLIENT_ID` and `INTUIT_PROD_CLIENT_SECRET`.
4. Deploy the WMS and the Convex functions together. The bridge refuses a request whose environment differs from its own.
5. Open `https://total-health-supply-wms.vercel.app/quickbooks` and press **Connect**. Connect starts only from the origin of `INTUIT_REDIRECT_URI`, so a production Connect from `localhost` stops with a redirect mismatch.
6. Approve your company on Intuit's screen.

## Move the sandbox keys to the new names

The WMS and Convex no longer read `INTUIT_CLIENT_ID` or `INTUIT_CLIENT_SECRET`. While a runtime still has those names and lacks the new pair, the QuickBooks page says so.

The stored tokens are sealed with a key derived from the client ID and secret values, not their names. To keep the saved sandbox connection, copy the values of `INTUIT_CLIENT_ID` and `INTUIT_CLIENT_SECRET` into `INTUIT_DEV_CLIENT_ID` and `INTUIT_DEV_CLIENT_SECRET` on Convex. Then press **Check**, and delete the old names. Until you set the new names, the bridge answers with the missing names and changes nothing.

If you set different sandbox values, the saved tokens become unreadable on the next sandbox request. The connection is then marked lost, and you press **Connect** again.

## Switch from sandbox to production

One Convex deployment holds one connection per org. Setting that deployment to production does not open, rotate, or delete the saved sandbox tokens. Check and the inventory read both report that the saved connection belongs to another environment, and they read nothing.

A production **Connect** replaces the saved sandbox connection. Item IDs saved in `skus.qboItemId` may come from the sandbox. The comparison never uses them to match, so a sandbox ID never points at a production item.

## Compare inventory

1. Open **QuickBooks** in the sidebar and press **Compare inventory**.
2. Check the company, environment, and realm on the page. A sandbox company is labeled as a test company.
3. The page loads the saved QuickBooks read and compares it with the WMS as it is now. It does not contact QuickBooks. The **QuickBooks data** line shows when the saved read finished.
4. To read QuickBooks again, press **Update from QuickBooks**. The page counts the QuickBooks items and WMS SKUs read so far. A company with tens of thousands of items takes a few minutes. To give up, press **Stop**.
5. Pick a group, such as **Needs attention** or **Different**, and search by SKU, title, or QuickBooks item. Counts and search cover the whole read.
6. To work in a spreadsheet, press **Download all rows as CSV**. The file holds every row that the current group and search match.

The first visit for a company has no saved read. Press **Update from QuickBooks** once to create it.

An update replaces the saved read only when every QuickBooks page arrives, no item repeats, and QuickBooks counts the same number of items at the end. If an update stops, the page names the reason and the previous saved read stays. Only the QuickBooks items are saved. WMS SKUs and stock are always read when the page opens, so a stock change shows on the next visit without an update.

A partial read shows no rows. That rule keeps an unread item from looking like an item that QuickBooks lacks. [QuickBooks inventory comparison rules](quickbooks-inventory-comparison.md) lists how a read is paged and saved, how rows are matched, and when a read counts as complete.

## If the callback loses your session

If the Clerk session lapses during the callback, Clerk sends you to sign-in. The return URL can include the one-time authorization code. Hosting logs may record that callback URL. The code works once. The attempt expires after 10 minutes. Press **Connect** again.
