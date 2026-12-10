import type { Metadata } from "next";
import { SignUp } from "@clerk/nextjs";

import { TURNAROUND } from "@/lib/members/onboarding";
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
      <header className="mb-6 w-full max-w-[25rem] text-center">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.01em] text-ink">Become a member</h1>
        <p className="mt-2 text-pretty font-display text-sm leading-relaxed text-ink-secondary">
          Membership is free. Create your login, then tell us about your practice. We review each practice, {TURNAROUND}.
        </p>
      </header>
      <SignUp forceRedirectUrl="/welcome" />
    </div>
  );
}
