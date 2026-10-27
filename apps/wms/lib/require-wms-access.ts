import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { WMS_ADMIN_ORG_SLUG } from "@/lib/wms-org";

export async function requireWmsAccess() {
  const { userId, orgSlug } = await auth.protect();
  if (orgSlug !== WMS_ADMIN_ORG_SLUG) {
    redirect("/access");
  }
  return { userId, orgSlug };
}
