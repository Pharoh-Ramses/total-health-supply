"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";

export type CategoryOption = {
  slug: string;
  title: string;
  parent: string | null;
};

const RESULT_LIMIT = 8;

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
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const bySlug = useMemo(
    () => new Map((options ?? []).map((option) => [option.slug, option])),
    [options],
  );
  const needle = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (needle === "" || !options) return [];
    const taken = new Set(selected);
    const matches = options.filter(
      (option) =>
        !taken.has(option.slug) &&
        `${option.title} ${option.parent ?? ""}`.toLowerCase().includes(needle),
    );
    return matches
      .sort(
        (a, b) =>
          Number(!a.title.toLowerCase().startsWith(needle)) -
          Number(!b.title.toLowerCase().startsWith(needle)),
      )
      .slice(0, RESULT_LIMIT);
  }, [needle, options, selected]);
  const open = results.length > 0;
  const highlighted = Math.min(active, results.length - 1);

  function add(option: CategoryOption) {
    onChange([...selected, option.slug]);
    setQuery("");
    setActive(0);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && open) {
      event.preventDefault();
      setActive((highlighted + 1) % results.length);
    } else if (event.key === "ArrowUp" && open) {
      event.preventDefault();
      setActive((highlighted - 1 + results.length) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (open) add(results[highlighted]);
    } else if (event.key === "Escape") {
      setQuery("");
    } else if (
      event.key === "Backspace" &&
      query === "" &&
      selected.length > 0
    ) {
      onChange(selected.slice(0, -1));
    }
  }

  return (
    <div className="font-display text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={`${id}-input`} className="text-ink-secondary">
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
      <div className="relative mt-2">
        <input
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={
            open ? `${id}-option-${highlighted}` : undefined
          }
          autoComplete="off"
          placeholder={
            options ? "Search categories to add" : "Loading categories…"
          }
          value={query}
          disabled={disabled || !options}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setQuery("")}
          className="h-10 w-full rounded-md border border-border bg-bg px-3 placeholder:text-muted disabled:opacity-60"
        />
        {open ? (
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-label="Matching categories"
            className="absolute inset-x-0 top-full z-[var(--z-dropdown)] mt-1 max-h-80 overflow-y-auto rounded-md border border-border bg-bg p-1 shadow-[var(--shadow-dropdown)] wms-scroll"
          >
            {results.map((option, index) => (
              <li
                key={option.slug}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={index === highlighted}
                onMouseDown={(event) => {
                  event.preventDefault();
                  add(option);
                }}
                onMouseEnter={() => setActive(index)}
                className={[
                  "flex cursor-pointer items-baseline justify-between gap-3 rounded-sm px-2.5 py-2",
                  index === highlighted ? "bg-primary-subtle" : "",
                ].join(" ")}
              >
                <span className="text-ink">{option.title}</span>
                {option.parent ? (
                  <span className="truncate text-xs text-muted">
                    {option.parent}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {needle !== "" && !open && options ? (
          <p className="mt-1 text-xs text-muted" role="status">
            No unselected category matches “{query.trim()}”.
          </p>
        ) : null}
      </div>
    </div>
  );
}
