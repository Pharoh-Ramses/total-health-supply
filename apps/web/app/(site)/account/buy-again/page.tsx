import type { Metadata } from "next";

import { AccountShell } from "@/components/account/account-shell";
import { BuyAgainPatternsList } from "@/components/account/buy-again-patterns-list";
import { CustomerUnmatched } from "@/components/account/customer-unmatched";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import { getBuyAgainPatternsForCustomer } from "@/lib/payload/commerce-queries";

export const metadata: Metadata = {
  title: "Buy again",
};

export default async function BuyAgainPage() {
  const session = await getCustomerSession();

  if (!session.matched) {
    return (
      <AccountShell
        title="Buy again"
        description="Reorder items from your purchase history."
      >
        <CustomerUnmatched email={session.email} />
      </AccountShell>
    );
  }

  const patterns = await getBuyAgainPatternsForCustomer(
    session.customer.id,
    session.email,
    { limit: 48 },
  );

  return (
    <AccountShell
      title="Buy again"
      description={`${patterns.length} ${patterns.length === 1 ? "product" : "products"} from your order history, ranked by how often you buy them.`}
    >
      <BuyAgainPatternsList patterns={patterns} />
    </AccountShell>
  );
}
