import { AccountShell } from "@/components/account/account-shell";

export default function LoadingPayments() {
  return (
    <AccountShell title="Payment methods">
      <div
        role="status"
        className="animate-pulse rounded-xl border border-border bg-surface p-8 text-sm text-muted"
      >
        Loading your saved cards…
      </div>
    </AccountShell>
  );
}
