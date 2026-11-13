import Link from "next/link";
import { api } from "@ths/backend/api";
import { PortalFrame } from "@/components/account/portal-frame";
import { BuyAgainPatternsList } from "@/components/account/buy-again-patterns-list";
import { SavedProductsEditor } from "@/components/welcome/saved-products-editor";
import { RequestPricing } from "@/components/welcome/request-pricing";
import { accountClient, getAccountPortal } from "@/lib/commerce/account";
import { getBuyAgainPatternsForCustomer } from "@/lib/commerce/queries";
import { getSavedProductItems } from "@/lib/members/queries";
import { formatPrice } from "@/lib/utils";
export default async function ProductsPage() {
  const portal = await getAccountPortal();
  if (portal.kind !== "client")
    return <PortalFrame title="Products & pricing">{null}</PortalFrame>;
  const client = await accountClient();
  const [catalog, patterns] = await Promise.all([
    client.query(api.account.catalog, {}),
    getBuyAgainPatternsForCustomer(),
  ]);
  const products = await getSavedProductItems(
    catalog.rows
      .filter((r) => r.saved)
      .map((r) => ({ skuId: r.skuId, savedAt: 0 })),
  );
  const unpriced = catalog.rows.filter(
    (r) => r.saved && r.price.kind === "none",
  ).length;
  return (
    <PortalFrame
      title="Products & pricing"
      description="The supplies you rely on, with your practice’s pricing alongside."
    >
      <section className="mb-8 rounded-xl border border-border bg-surface p-5">
        <h2 className="font-display text-lg font-semibold">Your pricing</h2>
        <p className="my-3 text-sm text-ink-secondary">
          {catalog.request
            ? `${catalog.request.status === "open" ? "Our team is reviewing" : "Our team has reviewed"} your request for ${catalog.request.skuCount} products, submitted ${new Date(catalog.request.requestedAt).toLocaleDateString("en-US")}.`
            : "Save products below to start your pricing request."}
        </p>
        {catalog.pricing === "approved" && unpriced > 0 && (
          <RequestPricing
            count={catalog.rows.filter((row) => row.saved).length}
          />
        )}
      </section>
      {catalog.rows.length > 0 ? (
        <div className="mb-10 overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">
              Saved products and practice prices
            </caption>
            <thead className="bg-surface">
              <tr>
                <th className="p-4">Product</th>
                <th className="p-4">Retail</th>
                <th className="p-4">Your price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {catalog.rows.map((row) => (
                <tr key={row.skuId}>
                  <td className="p-4">
                    {row.slug ? (
                      <Link
                        className="font-semibold text-primary"
                        href={`/products/${row.slug}`}
                      >
                        {row.title}
                      </Link>
                    ) : (
                      <span>{row.title}</span>
                    )}
                    <p className="mt-1 text-xs text-muted">
                      {row.sku}
                      {!row.slug ? " · No longer listed" : ""}
                    </p>
                  </td>
                  <td className="whitespace-nowrap p-4">
                    {row.retailPrice === null
                      ? "Unavailable"
                      : formatPrice(row.retailPrice)}
                  </td>
                  <td className="whitespace-nowrap p-4">
                    {row.price.kind === "negotiated" ? (
                      <span className="font-semibold text-primary">
                        {formatPrice(row.price.unitPrice)}
                      </span>
                    ) : row.price.kind === "requested" ? (
                      "In review"
                    ) : (
                      "Not requested"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <SavedProductsEditor products={products} />
      <section className="mt-12">
        <h2 className="mb-4 font-display text-lg font-semibold">
          Ordered before
        </h2>
        <BuyAgainPatternsList patterns={patterns} />
      </section>
    </PortalFrame>
  );
}
