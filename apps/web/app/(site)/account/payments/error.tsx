"use client";

import { AccountShell } from "@/components/account/account-shell";
import { Button } from "@/components/ui/button";

export default function PaymentsError({
  unstable_retry,
}: {
  unstable_retry: () => void;
}) {
  return (
    <AccountShell title="Payment methods">
      <div
        role="alert"
        className="space-y-4 rounded-xl border border-border bg-surface p-6"
      >
        <p className="text-sm text-ink-secondary">
          We could not load your payment methods. Try again to see your latest
          cards.
        </p>
        <Button onClick={unstable_retry}>Try again</Button>
      </div>
    </AccountShell>
  );
}
