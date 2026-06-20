import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-6 py-12 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-sm">
          <p className="font-display text-base font-semibold text-ink">
            Total Health Supply
          </p>
          <p className="mt-2 text-pretty text-sm text-ink-secondary">
            Medical supplies for clinics, practices, and care facilities.
            Search by SKU or product name across our full catalog.
          </p>
        </div>
        <nav className="flex flex-wrap gap-x-8 gap-y-3 font-display text-sm">
          <Link href="/products" className="text-ink-secondary hover:text-primary">
            All products
          </Link>
          <Link href="/categories" className="text-ink-secondary hover:text-primary">
            Categories
          </Link>
          <Link href="/search" className="text-ink-secondary hover:text-primary">
            Search
          </Link>
          <Link href="/account" className="text-ink-secondary hover:text-primary">
            Account
          </Link>
        </nav>
      </div>
      <div className="border-t border-border px-6 py-4">
        <p className="mx-auto max-w-7xl font-display text-xs text-muted">
          © {new Date().getFullYear()} Total Health Supply. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
