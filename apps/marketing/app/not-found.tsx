import { AppAnchor } from "@/components/app-anchor";
import { MarketingShell } from "@/components/marketing-shell";

export default function NotFound() {
  return (
    <MarketingShell>
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <p className="font-display text-sm font-semibold tracking-tight text-primary">
        404
      </p>
      <h1 className="mt-3 font-display text-[clamp(1.85rem,3vw,2.5rem)] font-semibold tracking-[-0.03em] text-ink">
        We can&apos;t find that page
      </h1>
      <p className="mt-4 max-w-md text-pretty text-ink-secondary">
        The address may be out of date. Go back home, or browse supplies in the
        shop.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <AppAnchor
          href="/products"
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
        >
          Browse supplies
        </AppAnchor>
        <AppAnchor
          href="/"
          className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          Back to home
        </AppAnchor>
      </div>
    </div>
    </MarketingShell>
  );
}
