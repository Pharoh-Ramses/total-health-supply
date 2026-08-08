import type { Metadata } from "next";

import { buildPageMetadata } from "@/lib/seo/metadata";

// No path/canonical: child account routes only override title and would
// otherwise inherit a misleading /account canonical while noindexed.
export const metadata: Metadata = buildPageMetadata({
  title: "Account",
  description: "Manage your Total Health Supply account, orders, and addresses.",
  noIndex: true,
});

export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
