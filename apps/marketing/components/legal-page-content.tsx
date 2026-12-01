import { AppAnchor } from "@/components/app-anchor";
import type { LegalPage } from "@/lib/content/legal-page-types";

export function LegalPageContent({ page }: { page: LegalPage }) {
  return (
    <article className="mx-auto w-full max-w-3xl px-6 py-10">
      <header className="border-b border-border pb-6">
        <p className="font-display text-sm font-semibold tracking-tight text-primary">
          Policies
        </p>
        <h1 className="mt-2 font-display text-[clamp(1.75rem,3vw,2.25rem)] font-semibold leading-tight text-ink">
          {page.title}
        </h1>
      </header>

      {page.bodyHtml ? (
        <div
          className="prose-product mt-8 text-pretty text-ink-secondary"
          dangerouslySetInnerHTML={{ __html: page.bodyHtml }}
        />
      ) : (
        <p className="mt-8 font-display text-sm text-muted">
          This page has not been published yet.
        </p>
      )}

      {page.slug === "credit-program-terms-and-conditions" ? (
        <aside className="mt-10 flex flex-col gap-4 rounded-lg border border-border bg-surface p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-ink">
              Ready to request business credit terms?
            </h2>
            <p className="mt-1 text-pretty text-sm text-ink-secondary">
              Submit your business details, bank reference, and trade references online for credit review.
            </p>
          </div>
          <AppAnchor
            href="/credit-application"
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
          >
            Apply for business credit
          </AppAnchor>
        </aside>
      ) : null}
    </article>
  );
}
