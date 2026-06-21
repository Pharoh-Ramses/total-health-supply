import { ClerkProvider } from "@clerk/nextjs";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getPrimaryNav } from "@/lib/nav-data";

export default async function SiteLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const navItems = await getPrimaryNav();

  return (
    <ClerkProvider>
      <SiteHeader items={navItems} />
      <main className="flex flex-1 flex-col">{children}</main>
      <SiteFooter />
    </ClerkProvider>
  );
}
