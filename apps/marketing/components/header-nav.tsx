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
          ? "flex flex-wrap items-center gap-0.5"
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
}: {
  href: string;
  label: string;
  active?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <AppAnchor
      href={href}
      onClick={onNavigate}
      className={cn(
        "inline-flex items-center rounded-md px-3 py-2 font-display text-sm font-medium transition-colors",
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
  const active =
    (item.href && isActive(pathname, item.href)) ||
    item.items.some((link) => isActive(pathname, link.href));

  useEffect(() => {
    if (orientation === "vertical") return;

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
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [orientation]);

  if (orientation === "vertical") {
    return (
      <div className="flex flex-col gap-1">
        <span className="px-3 py-1 font-display text-xs font-semibold text-muted">
          {item.label}
        </span>
        <ul className="flex flex-col gap-0.5 pl-2">
          {item.items.map((link) => (
            <li key={link.label}>
              <NavLink
                href={link.href}
                label={link.label}
                active={isActive(pathname, link.href)}
                onNavigate={onNavigate}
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
        type="button"
        className={cn(
          "inline-flex items-center gap-1 rounded-md px-3 py-2 font-display text-sm font-medium transition-colors",
          active || open
            ? "bg-primary-subtle text-primary"
            : "text-ink-secondary hover:bg-surface hover:text-ink",
        )}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        {item.label}
        <ChevronIcon open={open} />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          className="absolute left-0 top-[calc(100%+4px)] z-[var(--z-dropdown)] min-w-[15rem] overflow-hidden rounded-lg border border-border bg-bg py-1 shadow-[var(--shadow-dropdown)]"
        >
          {item.items.map((link) => (
            <AppAnchor
              key={link.label}
              href={link.href}
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onNavigate?.();
              }}
              className="block px-4 py-2.5 font-display text-sm text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
            >
              {link.label}
            </AppAnchor>
          ))}
        </div>
      )}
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
