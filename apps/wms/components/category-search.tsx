"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";

export type CategoryOption = {
  slug: string;
  title: string;
  parent: string | null;
};

const RESULT_LIMIT = 8;

export function CategorySearch({
  id,
  options,
  exclude = [],
  onPick,
  onEmptyBackspace,
  disabled = false,
  placeholder,
  ariaLabel,
  className,
}: {
  id?: string;
  options: CategoryOption[] | undefined;
  exclude?: string[];
  onPick: (option: CategoryOption) => void;
  onEmptyBackspace?: () => void;
  disabled?: boolean;
  placeholder: string;
  ariaLabel?: string;
  className: string;
}) {
  const generated = useId();
  const base = id ?? generated;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const needle = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (needle === "" || !options) return [];
    const taken = new Set(exclude);
    return options
      .filter(
        (option) =>
          !taken.has(option.slug) &&
          `${option.title} ${option.parent ?? ""}`
            .toLowerCase()
            .includes(needle),
      )
      .sort(
        (a, b) =>
          Number(!a.title.toLowerCase().startsWith(needle)) -
          Number(!b.title.toLowerCase().startsWith(needle)),
      )
      .slice(0, RESULT_LIMIT);
  }, [needle, options, exclude]);
  const open = results.length > 0;
  const highlighted = Math.min(active, results.length - 1);

  function pick(option: CategoryOption) {
    onPick(option);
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
      if (open) pick(results[highlighted]);
    } else if (event.key === "Escape") {
      setQuery("");
    } else if (event.key === "Backspace" && query === "") {
      onEmptyBackspace?.();
    }
  }

  return (
    <div className="relative font-display text-sm">
      <input
        id={base}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={`${base}-list`}
        aria-autocomplete="list"
        aria-activedescendant={
          open ? `${base}-option-${highlighted}` : undefined
        }
        autoComplete="off"
        placeholder={options ? placeholder : "Loading categories…"}
        value={query}
        disabled={disabled || !options}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setQuery("")}
        className={`${className} placeholder:text-muted disabled:opacity-60`}
      />
      {open ? (
        <ul
          id={`${base}-list`}
          role="listbox"
          aria-label="Matching categories"
          className="absolute left-0 top-full z-[var(--z-dropdown)] mt-1 max-h-80 w-full min-w-72 overflow-y-auto rounded-md border border-border bg-bg p-1 shadow-[var(--shadow-dropdown)] wms-scroll"
        >
          {results.map((option, index) => (
            <li
              key={option.slug}
              id={`${base}-option-${index}`}
              role="option"
              aria-selected={index === highlighted}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(option);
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
        <p
          className="absolute left-0 top-full mt-1 whitespace-nowrap text-xs text-muted"
          role="status"
        >
          No category matches “{query.trim()}”.
        </p>
      ) : null}
    </div>
  );
}
