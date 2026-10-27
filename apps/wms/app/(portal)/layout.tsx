import type { ReactNode } from "react";

import { ConvexClientProvider } from "@/components/convex-provider";
import { WmsShell } from "@/components/wms-shell";
import { requireWmsAccess } from "@/lib/require-wms-access";

export default async function PortalLayout({ children }: { children: ReactNode }) {
  await requireWmsAccess();

  return (
    <WmsShell>
      <ConvexClientProvider>{children}</ConvexClientProvider>
    </WmsShell>
  );
}
