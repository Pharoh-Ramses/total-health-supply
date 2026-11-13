import { AccountShell } from "@/components/account/account-shell";

export default function Loading() {
  return (
    <AccountShell title="Purchasing workspace">
      <div
        role="status"
        className="animate-pulse space-y-6 motion-reduce:animate-none"
      >
        <span className="sr-only">Loading account details</span>
        <div className="grid grid-cols-3 gap-3 rounded-xl border border-border bg-bg p-5">
          {[1, 2, 3].map((item) => (
            <div key={item} className="h-10 rounded-md bg-surface" />
          ))}
        </div>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
          <div className="space-y-5 rounded-xl border border-border bg-bg p-6">
            <div className="h-5 w-28 rounded bg-surface" />
            {[1, 2, 3].map((item) => (
              <div key={item} className="h-20 rounded-lg bg-surface" />
            ))}
          </div>
          <div className="h-56 rounded-xl border border-border bg-bg" />
        </div>
      </div>
    </AccountShell>
  );
}
