import { getAuthUser } from "@/lib/auth";
import { getCustomerByEmail } from "@/lib/payload/commerce-queries";
import type { PortalCustomer } from "@/lib/payload/commerce-types";
import { mapPortalCustomer } from "@/lib/payload/commerce-mappers";

export type CustomerSession =
  | {
      matched: true;
      email: string;
      customer: PortalCustomer;
    }
  | {
      matched: false;
      email: string | null;
    };

export async function getCustomerSession(): Promise<CustomerSession> {
  const user = await getAuthUser();
  const email = user?.primaryEmailAddress?.emailAddress?.trim().toLowerCase() ?? null;

  if (!email) {
    return { matched: false, email: null };
  }

  const customer = await getCustomerByEmail(email);

  if (!customer) {
    return { matched: false, email };
  }

  return {
    matched: true,
    email,
    customer: mapPortalCustomer(customer),
  };
}
