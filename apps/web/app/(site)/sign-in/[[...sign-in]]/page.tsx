import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";

import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Sign in",
  description: "Sign in to your Total Health Supply account.",
  path: "/sign-in",
  noIndex: true,
});

export default function SignInPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-surface/60 px-4 py-12 sm:px-6 sm:py-16">
      <SignIn />
    </div>
  );
}
