"use client";

import { useState } from "react";

import {
  CatalogFilterLink,
  type CatalogFilterOption,
} from "@/components/catalog/catalog-filter-link";

type CatalogFilterSectionProps = {
  title: string;
  noun: string;
  options: CatalogFilterOption[];
  visibleCount: number;
};

export function CatalogFilterSection({
  title,
  noun,
  options,
  visibleCount,
}: CatalogFilterSectionProps) {
  const [expanded, setExpanded] = useState(() =>
    options.slice(visibleCount).some((option) => option.active),
  );
  const collapsible = options.length > visibleCount;
  const shown = expanded ? options : options.slice(0, visibleCount);

  return (
    <section>
      <h2 className="px-2 font-display text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        {title}
      </h2>
      <ul className="mt-2 space-y-px">
        {shown.map((option) => (
          <li key={option.href}>
            <CatalogFilterLink {...option} />
          </li>
        ))}
      </ul>
      {collapsible && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="mt-1 flex min-h-11 w-full items-center rounded-md px-2 font-display text-sm font-medium text-primary hover:bg-surface lg:min-h-8"
        >
          {expanded ? `Show fewer ${noun}` : `Show all ${options.length} ${noun}`}
        </button>
      )}
    </section>
  );
}
