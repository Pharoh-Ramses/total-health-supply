import { getAuthUser } from "@/lib/auth";

import { findSquareCustomer, listCards, type SavedCard } from "./cards";

export type SignedInShopper = { clerkUserId: string; email: string; givenName?: string; familyName?: string };

export async function signedInShopper(): Promise<SignedInShopper | null> {
  const user = await getAuthUser();
  const email = user?.primaryEmailAddress?.emailAddress?.trim().toLowerCase();
  if (!user || !email) return null;
  return {
    clerkUserId: user.id,
    email,
    givenName: user.firstName?.trim() || undefined,
    familyName: user.lastName?.trim() || undefined,
  };
}

/** Reads never create a Square customer, so browsing checkout leaves nothing behind in Square. */
export async function listShopperCards(clerkUserId: string): Promise<SavedCard[]> {
  const customerId = await findSquareCustomer(clerkUserId);
  return customerId ? listCards(customerId) : [];
}
