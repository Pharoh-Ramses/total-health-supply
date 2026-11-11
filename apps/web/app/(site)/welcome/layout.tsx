import type { Metadata } from "next";

import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Become a member",
  description: "Set up your practice on Total Health Supply.",
  noIndex: true,
});

export default function WelcomeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
