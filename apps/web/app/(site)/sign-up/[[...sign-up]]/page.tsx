import type { Metadata } from "next";
import { SignUp } from "@clerk/nextjs";

import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Sign up",
  description: "Create a Total Health Supply account to order medical supplies.",
  path: "/sign-up",
  noIndex: true,
});

export default function SignUpPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-surface/60 px-4 py-12 sm:px-6 sm:py-16">
      <SignUp forceRedirectUrl="/welcome" />
    </div>
  );
}
