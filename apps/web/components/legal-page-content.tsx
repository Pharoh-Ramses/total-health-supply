import type { LegalPage } from "@/lib/payload/legal-page-types";

export function LegalPageContent({ page }: { page: LegalPage }) {
  return (
    <article className="mx-auto w-full max-w-3xl px-6 py-10">
      <header>
        <h1 className="font-display text-[clamp(1.75rem,3vw,2.25rem)] font-semibold leading-tight text-ink">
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
    </article>
  );
}
