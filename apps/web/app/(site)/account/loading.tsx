import { AccountShell } from "@/components/account/account-shell";
export default function Loading() {
  return (
    <AccountShell title="Your account">
      <div role="status" className="animate-pulse space-y-4">
        <span className="sr-only">Loading account details</span>
        <div className="h-36 rounded-xl bg-surface" />
        <div className="h-20 rounded-xl bg-surface" />
        <div className="h-20 rounded-xl bg-surface" />
      </div>
    </AccountShell>
  );
}
