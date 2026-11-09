# QuickBooks inventory comparison rules

The inventory comparison on `/quickbooks/inventory` reads QuickBooks and the WMS and writes to neither. The browser pulls both systems in bounded pages, holds every page, and compares only after every page has arrived. These rules live in `packages/backend/convex/lib/qbo/comparison.ts`, `lib/qbo/collect.ts`, `lib/qbo/intuit.ts`, `qboCatalog.ts`, and `qboBridge.ts`.

## How a read moves

| Step | Request | Reply |
| --- | --- | --- |
| Start | `POST /api/quickbooks/inventory` with `{"op":"start"}` | The company, the QuickBooks item count, and one signed cursor for each source |
| Page | The same route with `{"op":"page","cursor":"..."}` | One page of one source and the cursor for the next page |

The route relays each request to the Convex bridge as a signed `inventory_start` or `inventory_page` envelope. The browser reads `inventoryLevels` and then `skus`, one page at a time. In parallel, it reads QuickBooks items one page at a time.

| Limit | Value |
| --- | --- |
| Rows in one WMS page | at most 1,000 |
| Bytes Convex reads for one WMS page | at most 4 MiB |
| Row bytes in any page | at most 1,000,000. A larger page is read again with half as many rows. |
| Bytes in one route reply | at most 1,500,000, sent with `Content-Length`. Vercel allows 4,500,000. |
| Pages for one source | at most 2,000 |
| Read lifetime | 20 minutes from Start |

A cursor holds the user, the org, the environment, the realm, the page number, and the position. It holds no token. Convex signs it with an HMAC key derived from the Intuit client secret. Convex refuses a cursor that another user or org sends, a cursor for another environment, a changed cursor, and a cursor past its 20 minutes.

## What is read from QuickBooks

| Request | Value |
| --- | --- |
| Count | `SELECT COUNT(*) FROM Item WHERE Active IN (true, false)` |
| Page | `SELECT * FROM Item WHERE Active IN (true, false) ORDERBY Id STARTPOSITION <n> MAXRESULTS 1000` |
| Method | `GET /v3/company/<realm>/query?query=<statement>&minorversion=75` |
| Page size | 1,000 items, Intuit's maximum |
| Time limit | 10 seconds per request, 25 seconds per page |

`Active IN (true, false)` includes inactive items. Without it, Intuit returns active items only.

When 1,000 items exceed the row-byte limit, the page keeps the items that fit, and the next page starts right after the last item kept. Before each page, the bridge checks that the saved connection still has the realm and environment that the read started with.

## When a read counts as complete

A read is complete only when all of these hold:

- Each source reached its last page. A QuickBooks page with fewer than 1,000 items, or with no `Item` key, is the last page.
- Every nonempty QuickBooks page echoes the exact `startPosition` that was requested.
- Every page arrived in order, from the source it was asked for.
- No QuickBooks item `Id` and no WMS SKU record appears twice across all pages.
- A second QuickBooks count, read with the last page, equals the number of distinct items read.
- Every item has a string `Id`, `Name`, and `Type`, and any `QtyOnHand` is a finite number.

Otherwise, the page shows no rows and names the reason. A brief Intuit outage or a busy connection is retried twice on the same page, after 1 and 3 seconds. A 401 refreshes the token once and reads the same page again.

| Stop | Cause |
| --- | --- |
| `provider_failed` | Intuit refused or did not answer, with the HTTP status, the fault code, and `intuit_tid` |
| `malformed_response` | A count or page that this app could not read |
| `duplicate_id` | An item or SKU record that arrived twice |
| `count_mismatch` | The count at the end differs from the items read |
| `connection_changed` | The saved connection moved to another realm or environment |
| `expired` | The read ran past 20 minutes |
| `bad_cursor` | A cursor that is changed, foreign, or for another environment |
| `page_limit` | A source passed 2,000 pages |
| `page_too_large` | One row cannot fit in a page |
| `catalog_unavailable` | Convex failed to read a page of the WMS |
| `unexpected_page` | A page arrived out of order |

## What is read from the WMS

`qboCatalog.levelPage` and `qboCatalog.skuPage` page through `inventoryLevels` and `skus` in creation order. Each stock row carries its SKU, its on-hand, and whether its location is counted, of kind `qbo`, or missing. No limit applies to the size of either table.

Actual on-hand for a SKU is the exact sum of `inventoryLevels.onHand` across every location except locations of kind `qbo`.

| Stock rows for a SKU | Actual on-hand |
| --- | --- |
| One or more at counted locations | The exact sum |
| None | **No warehouse stock record** |
| Only at a `qbo` location | **No warehouse stock record**, with a note that the placeholder is not warehouse stock |
| One at a location that no longer exists | **Unknown** |

The report counts stock rows at a `qbo` location, stock rows at a missing location, and stock rows whose SKU was not in the catalog read. SKUs of every status are compared, and the row shows a draft or archived status.

## What one read can and cannot see

A read takes as long as its pages take, often a few minutes. Each page is read at its own moment, so the report is not a snapshot of both systems at one instant. The page shows when the read started and finished.

- Every SKU and stock row that existed at Start is read once, because creation-order pages never repeat or skip a row and the app never deletes these tables.
- Stock rows are read before SKUs, so a counted stock row always finds its SKU.
- An item created in QuickBooks during the read either joins the last page or changes the final count, which stops the read.
- A quantity edited during the read shows the value from the moment its page was read. A SKU or stock row created after its source finished is not in the report.

## How rows match

The match key for `skus.sku` and for the QuickBooks `Sku` is the same.

1. Normalize the text to Unicode NFC.
2. Trim leading and trailing whitespace.
3. Lowercase it with `String.prototype.toLowerCase`.

Spaces and punctuation inside the SKU stay, so `GLV 1` and `GLV1` do not match. When the raw texts differ but the keys match, the row flags the difference. Item names never match a SKU.

| Result | When |
| --- | --- |
| Matches | One SKU and one active tracked Inventory item, with equal quantities |
| Different | The same pair, with unequal quantities |
| Not measured | The same pair, with no warehouse stock record, an unknown on-hand, no `QtyOnHand`, or a mix |
| Not stock in QuickBooks | One item of another kind, with or without a WMS SKU |
| WMS only | A SKU with no item under its key |
| QuickBooks only | An active tracked Inventory item with no SKU under its key |
| Duplicate SKU | More than one SKU or more than one item under one key. Nothing is compared. |
| No SKU in QuickBooks | An active tracked Inventory item with an empty `Sku` |

Only `Type` `Inventory` with `Active` true and `TrackQtyOnHand` true is stock. Inactive inventory, inventory without tracking, `NonInventory`, `Service`, `Category`, `Group`, and other types are never compared. The row notes the `Type` that QuickBooks sent. When such an item has no `Sku`, the report counts it by kind instead of listing it.

`QtyOnHand` stays as Intuit sent it, including negative and fractional values. A missing `QtyOnHand` shows **Not reported**. The difference is QuickBooks on-hand minus actual on-hand, as an exact decimal.

## Saved QuickBooks IDs

`skus.qboItemId` has no company or environment, so it may be a sandbox ID or a stale one. The comparison never uses it to match. After matching, the row flags it when it names a different item in this company, or when no item in this company has that ID.

## CSV export

The CSV holds every row that the current group and search match across the whole read, not only the rows on screen. The browser builds it from the complete result, so no download crosses the network. A text cell that starts with `=`, `+`, `-`, `@`, a tab, or a carriage return gets a leading apostrophe, so a spreadsheet does not run it as a formula. Quantity cells hold numbers, and negative numbers stay numbers.
