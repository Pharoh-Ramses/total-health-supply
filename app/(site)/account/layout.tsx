import type { Metadata } from "next";

// Minimal metadata: child routes will set their own description/OG to avoid
// inheriting the layout-level "Account" social tags when they only override title.
export const metadata: Metadata = {
  title: "Account",
  robots: { index: false, follow: false },
};

export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
