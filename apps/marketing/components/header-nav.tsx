"use client";

import { AppAnchor } from "@/components/app-anchor";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import type { NavItem } from "@/lib/nav-config";
import { cn } from "@/lib/utils";

type HeaderNavProps = {
  items: NavItem[];
  className?: string;
  orientation?: "horizontal" | "vertical";
  onNavigate?: () => void;
};

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

export function HeaderNav({
  items,
  className,
  orientation = "horizontal",
  onNavigate,
}: HeaderNavProps) {
  const pathname = usePathname();

  return (
    <ul
      className={cn(
        orientation === "horizontal"
          ? "flex flex-wrap items-center gap-x-1 gap-y-1"
          : "flex flex-col gap-1",
        className,
      )}
    >
      {items.map((item) =>
        item.type === "link" ? (
          <li key={item.label}>
            <NavLink
              href={item.href}
              label={item.label}
              active={isActive(pathname, item.href)}
              onNavigate={onNavigate}
              block={orientation === "vertical"}
            />
          </li>
        ) : (
          <li key={item.label}>
            <NavDropdown
              item={item}
              pathname={pathname}
              orientation={orientation}
              onNavigate={onNavigate}
            />
          </li>
        ),
      )}
    </ul>
  );
}

function NavLink({
  href,
  label,
  active,
  onNavigate,
  block = false,
}: {
  href: string;
  label: string;
  active?: boolean;
  onNavigate?: () => void;
  block?: boolean;
}) {
  return (
    <AppAnchor
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center rounded-md px-3 font-display text-sm font-medium transition-colors",
        focusRing,
        block && "w-full",
        active
          ? "bg-primary-subtle text-primary"
          : "text-ink-secondary hover:bg-surface hover:text-ink",
      )}
    >
      {label}
    </AppAnchor>
  );
}

function NavDropdown({
  item,
  pathname,
  orientation,
  onNavigate,
}: {
  item: Extract<NavItem, { type: "dropdown" }>;
  pathname: string;
  orientation: "horizontal" | "vertical";
  onNavigate?: () => void;
}) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const active =
    (item.href && isActive(pathname, item.href)) ||
    item.items.some((link) => isActive(pathname, link.href));

  useEffect(() => {
    if (!open || orientation === "vertical") return;

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, orientation]);

  if (orientation === "vertical") {
    return (
      <div className="flex flex-col gap-1">
        <span className="px-3 pt-2 font-display text-xs font-semibold text-muted">
          {item.label}
        </span>
        <ul className="flex flex-col gap-0.5">
          {item.items.map((link) => (
            <li key={link.label}>
              <NavLink
                href={link.href}
                label={link.label}
                active={isActive(pathname, link.href)}
                onNavigate={onNavigate}
                block
              />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        className={cn(
          "inline-flex min-h-11 items-center gap-1 rounded-md px-3 font-display text-sm font-medium transition-colors",
          focusRing,
          active || open
            ? "bg-primary-subtle text-primary"
            : "text-ink-secondary hover:bg-surface hover:text-ink",
        )}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {item.label}
        <ChevronIcon open={open} />
      </button>

      {open ? (
        <ul
          id={menuId}
          className="absolute left-0 top-[calc(100%+4px)] z-[var(--z-dropdown)] min-w-60 max-w-[min(20rem,calc(100vw-2rem))] max-h-[calc(100dvh-9rem)] overflow-y-auto rounded-lg border border-border bg-bg py-1 shadow-[var(--shadow-dropdown)]"
        >
          {item.items.map((link) => (
            <li key={link.label}>
              <NavLink
                href={link.href}
                label={link.label}
                active={isActive(pathname, link.href)}
                block
                onNavigate={() => {
                  setOpen(false);
                  onNavigate?.();
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={cn("size-3.5 transition-transform", open && "rotate-180")}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
