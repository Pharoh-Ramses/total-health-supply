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
    <div className="flex flex-1 items-center justify-center px-6 py-16">
      <SignUp forceRedirectUrl="/welcome" />
    </div>
  );
}
