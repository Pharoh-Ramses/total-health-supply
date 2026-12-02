import { PortalFrame } from "@/components/account/portal-frame";
import { AddressForm } from "@/components/account/address-form";
import { getCustomerSession } from "@/lib/commerce/customer-session";
export default async function AddressesPage() {
  const session = await getCustomerSession();
  return (
    <PortalFrame
      title="Addresses"
      description="Keep your billing and shipping details ready for your next order."
      personal
    >
      {session.matched && <AddressForm customer={session.customer} />}
    </PortalFrame>
  );
}
