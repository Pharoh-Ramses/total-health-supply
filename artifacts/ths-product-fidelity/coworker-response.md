# Draft reply to coworker (not sent)

Attach: `1-where-staff-edit.png`, `2-product-fidelity-migration.png`, `3-proposed-account-pricing.png`.

---

Hi,

Thanks for the questions. I put together three diagrams that show where we're headed. Green boxes exist in code today. Dashed amber boxes are proposals we haven't built or tested yet.

**Where staff update products and prices.** Product details live in one shared catalog. Staff edit them in the Products editor in the WMS (wms.totalhealth.supply). That covers the title, description, photo, standard list price, categories, and whether a product is published. The store at shop.totalhealth.supply reads from that same catalog, so a change made once shows up on the store. Marketing page copy, like stories and legal pages, stays in a separate marketing CMS. The marketing site links to the store for products. It doesn't keep its own copy of product data. The editor is built, but staff haven't done acceptance testing on it yet. (Diagram 1.)

**Proving old and new products match.** We won't rely on matching row counts. The plan is to map each old product to its new record by SKU and sell unit, and by pack size, brand, or maker code where we have them. Then we run a comparison report that flags missing or duplicate items and differences in text, photos, and prices. It also compares cart, checkout, and invoice totals for a guest, a standard account, and special-price accounts. Staff review the report. We fix anything wrong at its source and run it again until it's approved. (Diagram 2.)

**Keeping them in step if products change.** Old and new won't sync automatically in either direction. Until cutover, each kind of data has one named owner. Edits on the current site go in a change log and get re-imported. After cutover the WMS catalog is the only owner. The old site becomes read-only and is then retired.

**Were the special account prices brought over?** Not that we can confirm. The product import brought over product identity, photos, standard list prices, and categories. We haven't verified an export or import of per-account special prices. We also haven't designed or agreed how account pricing will work on the new store. Diagram 3 is a starting sketch for that discussion: one product record, a standard list price, and a separate price agreement per business account. Things like overlapping agreements, date ranges, quantity breaks, promotions, and tax and shipping rules are still open. I'd like your input on how special pricing works today.

**Current site and timing.** The current site stays live and untouched until the new one passes every gate in Diagram 2. That includes test orders, staff testing, and business sign-off. We don't have a cutover date yet. Once we plan it, I'll send it to you with notice of a short change freeze and the rollback plan. The rollback plan covers orders and payments taken during the switch, not only DNS.

Thanks,
