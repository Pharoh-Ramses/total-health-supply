import { getAuthUser, getAuthUserId } from "@/lib/auth";
import { ensureCustomerForUser } from "@/lib/commerce/ensure-customer";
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

/**
 * Resolve the signed-in Clerk user to a Payload customer.
 * Creates a storefront customer stub when needed so Square sandbox orders,
 * Woo imports, and empty new accounts all share one /account history.
 */
export async function getCustomerSession(): Promise<CustomerSession> {
  const [user, clerkUserId] = await Promise.all([getAuthUser(), getAuthUserId()]);
  const email = user?.primaryEmailAddress?.emailAddress?.trim().toLowerCase() ?? null;
  const firstName = user?.firstName?.trim() || null;
  const lastName = user?.lastName?.trim() || null;

  if (!clerkUserId) {
    return { matched: false, email, clerkUserId: null };
  }

  let customer = await getCustomerByClerkUserId(clerkUserId);

  if (!customer) {
    customer = await ensureCustomerForUser({
      clerkUserId,
      email,
      firstName,
      lastName,
      isPayingCustomer: false,
    });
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
