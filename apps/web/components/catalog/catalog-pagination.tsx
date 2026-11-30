import Link from "next/link";
import type { ReactNode } from "react";

import { LinkPendingHint } from "@/components/catalog/link-pending-hint";
import { buildCatalogUrl, type CatalogParams } from "@/lib/catalog-params";
import { cn } from "@/lib/utils";

type CatalogPaginationProps = {
  params: CatalogParams;
  page: number;
  totalPages: number;
  paging: "offset" | "cursor";
  continueCursor: string | null;
  prevCursor: string | null;
};

const WINDOW = 1;

export function pageRange(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }

  const pages = new Set<number>([1, total, current]);
  for (let offset = 1; offset <= WINDOW; offset += 1) {
    if (current - offset > 1) pages.add(current - offset);
    if (current + offset < total) pages.add(current + offset);
  }
  if (current <= 3) [2, 3, 4].forEach((value) => pages.add(value));
  if (current >= total - 2) [total - 3, total - 2, total - 1].forEach((value) => pages.add(value));

  const sorted = [...pages].filter((value) => value >= 1 && value <= total).sort((a, b) => a - b);
  const result: Array<number | "ellipsis"> = [];

  for (let index = 0; index < sorted.length; index += 1) {
    const value = sorted[index]!;
    const previous = sorted[index - 1];
    if (previous != null && value - previous > 1) {
      result.push(value - previous === 2 ? value - 1 : "ellipsis");
    }
    result.push(value);
  }

  return result;
}

export function CatalogPagination({
  params,
  page,
  totalPages,
  paging,
  continueCursor,
  prevCursor,
}: CatalogPaginationProps) {
  if (paging === "cursor") {
    const hasPrev = page > 1 || Boolean(params.cursor);
    const hasNext = Boolean(continueCursor);
    if (!hasPrev && !hasNext) return null;

    const previousHref =
      page <= 2 || !prevCursor
        ? buildCatalogUrl(params, { page: 1, cursor: null })
        : buildCatalogUrl(params, { page: page - 1, cursor: prevCursor });

    return (
      <Frame page={Math.min(page, totalPages)} totalPages={totalPages}>
        <div className="flex items-center gap-2">
          {page > 2 && (
            <PaginationButton href={buildCatalogUrl(params, { page: 1, cursor: null })}>
              First
            </PaginationButton>
          )}
          {hasPrev ? (
            <PaginationButton href={previousHref} rel="prev">
              <Chevron direction="left" />
              Previous
            </PaginationButton>
          ) : null}
          {hasNext && continueCursor ? (
            <PaginationButton
              href={buildCatalogUrl(params, { page: page + 1, cursor: continueCursor })}
              rel="next"
            >
              Next
              <Chevron direction="right" />
            </PaginationButton>
          ) : null}
        </div>
      </Frame>
    );
  }

  if (totalPages <= 1 || page > totalPages) return null;

  const items = pageRange(page, totalPages);

  return (
    <Frame page={page} totalPages={totalPages}>
      <div className="flex items-center gap-1.5">
        {page > 1 ? (
          <PaginationButton
            href={buildCatalogUrl(params, { page: page - 1, cursor: null })}
            rel="prev"
            label="Previous page"
          >
            <Chevron direction="left" />
            <span>Previous</span>
          </PaginationButton>
        ) : (
          <DisabledButton>
            <Chevron direction="left" />
            <span>Previous</span>
          </DisabledButton>
        )}

        <ul className="hidden items-center gap-1 sm:flex">
          {items.map((item, index) =>
            item === "ellipsis" ? (
              <li
                key={`ellipsis-${index}`}
                className="px-1.5 font-display text-sm text-muted"
                aria-hidden
              >
                …
              </li>
            ) : (
              <li key={item}>
                <Link
                  href={buildCatalogUrl(params, { page: item, cursor: null })}
                  className={cn(
                    "relative inline-flex h-10 min-w-10 items-center justify-center rounded-md border px-2.5 font-display text-sm font-medium tabular-nums transition-colors",
                    item === page
                      ? "border-primary bg-primary text-bg"
                      : "border-border text-ink hover:border-border-strong hover:bg-surface",
                  )}
                  aria-label={`Page ${item}`}
                  aria-current={item === page ? "page" : undefined}
                >
                  {item}
                  <LinkPendingHint className="absolute right-1 top-1 size-2" />
                </Link>
              </li>
            ),
          )}
        </ul>

        {page < totalPages ? (
          <PaginationButton
            href={buildCatalogUrl(params, { page: page + 1, cursor: null })}
            rel="next"
            label="Next page"
          >
            <span>Next</span>
            <Chevron direction="right" />
          </PaginationButton>
        ) : (
          <DisabledButton>
            <span>Next</span>
            <Chevron direction="right" />
          </DisabledButton>
        )}
      </div>
    </Frame>
  );
}

function Frame({
  page,
  totalPages,
  children,
}: {
  page: number;
  totalPages: number;
  children: ReactNode;
}) {
  return (
    <nav
      className="mt-10 flex items-center justify-between gap-4 border-t border-border pt-6"
      aria-label="Pagination"
    >
      <p className="font-display text-sm tabular-nums text-ink-secondary">
        Page {page.toLocaleString()} of {totalPages.toLocaleString()}
      </p>
      {children}
    </nav>
  );
}

function PaginationButton({
  href,
  rel,
  label,
  children,
}: {
  href: string;
  rel?: "prev" | "next";
  label?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      rel={rel}
      aria-label={label}
      className="relative inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border border-border px-3 font-display text-sm font-medium text-ink transition-colors hover:border-border-strong hover:bg-surface sm:h-10 sm:min-w-10"
    >
      {children}
      <LinkPendingHint className="absolute right-1 top-1 size-2" />
    </Link>
  );
}

function DisabledButton({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border border-border px-3 font-display text-sm font-medium text-muted opacity-50 sm:h-10 sm:min-w-10"
    >
      {children}
    </span>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={direction === "left" ? "M10 3.5 5.5 8l4.5 4.5" : "M6 3.5 10.5 8 6 12.5"} />
    </svg>
  );
}
