import "@payloadcms/next/css";

import type { ReactNode } from "react";

export default function PayloadAdminLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return children;
}
