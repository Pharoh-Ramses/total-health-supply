"use client";
import { AccountShell } from "@/components/account/account-shell";
export default function AccountError({ reset }: { reset: () => void }) {
  return (
    <AccountShell title="Account unavailable">
      <div role="alert" className="rounded-xl border border-border p-6">
        <p>We couldn’t load your account. Please try again.</p>
        <button
          className="mt-4 rounded-md bg-primary px-4 py-2 text-white"
          onClick={reset}
        >
          Try again
        </button>
      </div>
    </AccountShell>
  );
}
