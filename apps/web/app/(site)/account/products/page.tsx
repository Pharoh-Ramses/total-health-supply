import { api } from "@ths/backend/api";
import { PortalFrame } from "@/components/account/portal-frame";
import { ProductWorkspace } from "@/components/account/product-workspace";
import { accountClient, getAccountPortal } from "@/lib/commerce/account";

export default async function ProductsPage() {
  const portal = await getAccountPortal();
  if (portal.kind !== "client")
    return <PortalFrame title="Products & pricing">{null}</PortalFrame>;
  const client = await accountClient();
  const catalog = await client.query(api.account.catalog, {});
  return (
    <PortalFrame
      title="Products & pricing"
      description="Manage your practice's supplies, negotiated prices, and pricing requests in one list."
    >
      <ProductWorkspace
        catalog={catalog}
        canEditPractice={portal.client.canEditPractice}
      />
    </PortalFrame>
  );
}
