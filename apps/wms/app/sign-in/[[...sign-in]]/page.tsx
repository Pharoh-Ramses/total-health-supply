import { SignIn } from "@clerk/nextjs";

import { WmsLogo } from "@/components/wms-logo";

export default function SignInPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-surface px-4 py-10">
      <WmsLogo />
      <SignIn fallbackRedirectUrl="/" signUpUrl="/sign-up" />
    </div>
  );
}
