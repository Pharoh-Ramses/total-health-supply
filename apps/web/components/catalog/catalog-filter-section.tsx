"use client";

import Link from "next/link";
import { useId, useState } from "react";

import {
  CatalogFilterLink,
  type CatalogFilterOption,
} from "@/components/catalog/catalog-filter-link";

type CatalogFilterSectionProps = {
  title: string;
  noun: string;
  options: CatalogFilterOption[];
  visibleCount: number;
  clearHref: string | null;
};

export function CatalogFilterSection({
  title,
  noun,
  options,
  visibleCount,
  clearHref,
}: CatalogFilterSectionProps) {
  const headingId = useId();
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const collapsible = options.length > visibleCount;
  const search = query.trim().toLowerCase();

  let shown = options;
  if (search) {
    shown = options.filter((option) =>
      option.label.toLowerCase().includes(search),
    );
  } else if (collapsible && !expanded) {
    const popular = new Set(
      [...options]
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
        .slice(0, visibleCount),
    );
    shown = options.filter((option) => option.active || popular.has(option));
  }

  return (
    <section aria-labelledby={headingId}>
      <div className="flex min-h-8 items-center justify-between gap-2 px-2">
        <h2
          id={headingId}
          className="font-display text-xs font-semibold uppercase tracking-[0.08em] text-muted"
        >
          {title}
        </h2>
        {clearHref && (
          <Link
            href={clearHref}
            className="rounded-sm font-display text-xs font-medium text-primary hover:underline"
          >
            Clear
            <span className="sr-only"> {title.toLowerCase()} filter</span>
          </Link>
        )}
      </div>

      {collapsible && (
        <div className="mt-2 px-1">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Find a ${title.toLowerCase()}`}
            aria-label={`Find a ${title.toLowerCase()}`}
            className="h-10 w-full rounded-md border border-border-input bg-bg px-3 font-display text-sm text-ink placeholder:text-muted hover:border-ink-secondary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 lg:h-9"
          />
        </div>
      )}

      <ul className="mt-2 space-y-px">
        {shown.map((option) => (
          <li key={option.href}>
            <CatalogFilterLink {...option} />
          </li>
        ))}
      </ul>

      {search && shown.length === 0 && (
        <p className="px-2 py-2 font-display text-sm text-muted">
          No {noun} match “{query.trim()}”.
        </p>
      )}
      <p className="sr-only" aria-live="polite">
        {search ? `${shown.length} ${noun} match` : ""}
      </p>

      {collapsible && !search && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="mt-1 flex min-h-11 w-full items-center rounded-md px-2 font-display text-sm font-medium text-primary hover:bg-surface lg:min-h-8"
        >
          {expanded
            ? `Show popular ${noun} only`
            : `Show all ${options.length.toLocaleString()} ${noun}`}
        </button>
      )}
    </section>
  );
}
