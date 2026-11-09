import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { WMS_ADMIN_ORG_SLUG } from "@/lib/wms-org";

const wmsActor: unique symbol = Symbol("wmsActor");

export type WmsActor = {
  readonly userId: string;
  readonly orgId: string;
  readonly orgSlug: string;
  readonly [wmsActor]: true;
};

export async function requireWmsAccess(): Promise<WmsActor> {
  const { userId, orgId, orgSlug } = await auth.protect();
  if (orgSlug !== WMS_ADMIN_ORG_SLUG || !orgId) {
    redirect("/access");
  }
  return { userId, orgId, orgSlug, [wmsActor]: true };
}
