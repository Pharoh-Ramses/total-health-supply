"use client";

import { useId, useMemo } from "react";

import {
  CategorySearch,
  type CategoryOption,
} from "@/components/category-search";

export function CategoryPicker({
  options,
  selected,
  onChange,
  disabled,
}: {
  options: CategoryOption[] | undefined;
  selected: string[];
  onChange: (slugs: string[]) => void;
  disabled: boolean;
}) {
  const id = useId();
  const bySlug = useMemo(
    () => new Map((options ?? []).map((option) => [option.slug, option])),
    [options],
  );

  return (
    <div className="font-display text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-ink-secondary">
          Categories
        </label>
        <span className="text-xs tabular-nums text-muted">
          {selected.length === 0 ? "None yet" : `${selected.length} selected`}
        </span>
      </div>
      {selected.length > 0 ? (
        <ul
          className="mt-2 flex flex-wrap gap-1.5"
          aria-label="Selected categories"
        >
          {selected.map((slug) => {
            const option = bySlug.get(slug);
            return (
              <li
                key={slug}
                className="inline-flex items-center gap-1 rounded-sm border border-border bg-surface py-0.5 pl-2.5 pr-1"
              >
                <input type="hidden" name="category" value={slug} />
                <span>
                  {option?.title ?? slug}
                  {option?.parent ? (
                    <span className="text-muted"> in {option.parent}</span>
                  ) : null}
                </span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(selected.filter((s) => s !== slug))}
                  className="grid size-6 place-items-center rounded-sm text-muted hover:bg-surface-raised hover:text-ink disabled:pointer-events-none"
                  aria-label={`Remove ${option?.title ?? slug}`}
                >
                  <svg
                    viewBox="0 0 16 16"
                    className="size-3.5"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 4l8 8M12 4l-8 8"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="mt-2">
        <CategorySearch
          id={id}
          options={options}
          exclude={selected}
          disabled={disabled}
          placeholder="Search categories to add"
          onPick={(option) => onChange([...selected, option.slug])}
          onEmptyBackspace={() => {
            if (selected.length > 0) onChange(selected.slice(0, -1));
          }}
          className="h-10 w-full rounded-md border border-border bg-bg px-3"
        />
      </div>
    </div>
  );
}
