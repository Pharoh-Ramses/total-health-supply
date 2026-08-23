import Link from "next/link";

import { buildCatalogUrl, type CatalogParams } from "@/lib/catalog-params";
import { cn } from "@/lib/utils";

type CatalogPaginationProps = {
  params: CatalogParams;
  page: number;
  totalPages: number;
  continueCursor?: string | null;
  isDone?: boolean;
};

const WINDOW = 2;

function pageRange(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }

  const pages = new Set<number>([1, total, current]);
  for (let offset = 1; offset <= WINDOW; offset += 1) {
    if (current - offset > 1) pages.add(current - offset);
    if (current + offset < total) pages.add(current + offset);
  }

  const sorted = [...pages].sort((a, b) => a - b);
  const result: Array<number | "ellipsis"> = [];

  for (let index = 0; index < sorted.length; index += 1) {
    const value = sorted[index];
    const previous = sorted[index - 1];
    if (previous != null && value - previous > 1) {
      result.push("ellipsis");
    }
    result.push(value);
  }

  return result;
}

export function CatalogPagination({
  params,
  page,
  totalPages,
  continueCursor = null,
  isDone = true,
}: CatalogPaginationProps) {
  if (params.sort.startsWith("price-")) {
    const hasPrev = Boolean(params.cursor);
    const hasNext = Boolean(continueCursor) && !isDone;
    if (!hasPrev && !hasNext) return null;

    return (
      <nav
        className="mt-10 flex items-center justify-center gap-2"
        aria-label="Pagination"
      >
        {hasPrev ? (
          <PaginationButton
            href={buildCatalogUrl(params, { cursor: null, page: 1 })}
            label="First"
          />
        ) : null}
        {hasNext && continueCursor ? (
          <PaginationButton
            href={buildCatalogUrl(params, { cursor: continueCursor, page: 1 })}
            label="Next"
          />
        ) : null}
      </nav>
    );
  }

  if (totalPages <= 1) return null;

  const items = pageRange(page, totalPages);

  return (
    <nav
      className="mt-10 flex flex-col items-center gap-4 sm:flex-row sm:justify-between"
      aria-label="Pagination"
    >
      <p className="font-display text-sm text-muted">
        Page {page} of {totalPages.toLocaleString()}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-1">
        {page > 1 && (
          <PaginationButton
            href={buildCatalogUrl(params, { page: page - 1, cursor: null })}
            label="Previous"
          />
        )}

        <ul className="flex items-center gap-1">
          {items.map((item, index) =>
            item === "ellipsis" ? (
              <li
                key={`ellipsis-${index}`}
                className="px-2 font-display text-sm text-muted"
                aria-hidden
              >
                …
              </li>
            ) : (
              <li key={item}>
                <Link
                  href={buildCatalogUrl(params, { page: item, cursor: null })}
                  className={cn(
                    "inline-flex min-h-10 min-w-10 items-center justify-center rounded-md border px-3 font-display text-sm font-medium transition-colors",
                    item === page
                      ? "border-primary bg-primary text-bg"
                      : "border-border text-ink hover:bg-surface",
                  )}
                  aria-current={item === page ? "page" : undefined}
                >
                  {item}
                </Link>
              </li>
            ),
          )}
        </ul>

        {page < totalPages && (
          <PaginationButton
            href={buildCatalogUrl(params, { page: page + 1, cursor: null })}
            label="Next"
          />
        )}
      </div>
    </nav>
  );
}

function PaginationButton({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-10 items-center rounded-md border border-border px-4 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
    >
      {label}
    </Link>
  );
}
