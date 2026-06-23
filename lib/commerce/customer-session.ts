import { getAuthUser, getAuthUserId } from "@/lib/auth";
import { linkCustomerToClerkUser } from "@/lib/commerce/link-customer";
import { getCustomerByClerkUserId } from "@/lib/payload/commerce-queries";
import type { PortalCustomer } from "@/lib/payload/commerce-types";
import { mapPortalCustomer } from "@/lib/payload/commerce-mappers";

export type CustomerSession =
  | {
      matched: true;
      email: string;
      clerkUserId: string;
      customer: PortalCustomer;
    }
  | {
      matched: false;
      email: string | null;
      clerkUserId: string | null;
    };

export async function getCustomerSession(): Promise<CustomerSession> {
  const [user, clerkUserId] = await Promise.all([getAuthUser(), getAuthUserId()]);
  const email = user?.primaryEmailAddress?.emailAddress?.trim().toLowerCase() ?? null;

  if (!clerkUserId) {
    return { matched: false, email, clerkUserId: null };
  }

  let customer = await getCustomerByClerkUserId(clerkUserId);

  if (!customer) {
    customer = await linkCustomerToClerkUser({ clerkUserId, email });
  }

  if (!customer) {
    return { matched: false, email, clerkUserId };
  }

  return {
    matched: true,
    email: customer.email ?? email ?? "",
    clerkUserId,
    customer: mapPortalCustomer(customer),
  };
}
