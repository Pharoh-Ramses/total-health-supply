import type { ReactNode } from "react";

import { requireWmsAccess } from "@/lib/require-wms-access";

export default async function PortalTemplate({ children }: { children: ReactNode }) {
  await requireWmsAccess();
  return children;
}
