import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";

export const inputClass =
  "h-11 w-full rounded-md border border-border-input bg-bg px-3 font-display text-sm sm:h-10";
export const textareaClass =
  "min-h-28 w-full rounded-md border border-border-input bg-bg px-3 py-2 text-sm";
export const primaryButton =
  "inline-flex h-11 items-center rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40 sm:h-10";
export const secondaryButton =
  "inline-flex h-11 items-center rounded-md border border-border bg-bg px-4 font-display text-sm font-medium hover:bg-surface disabled:opacity-60 sm:h-10";
export const dangerButton =
  "inline-flex h-11 items-center rounded-md bg-danger px-4 font-display text-sm font-medium text-bg hover:opacity-90 disabled:opacity-60 sm:h-10";
export const linkClass = "text-primary underline-offset-2 hover:underline";

export function PageHeader({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          {title}
        </h1>
        {children ? (
          <p className="mt-2 max-w-[65ch] text-ink-secondary">{children}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block font-display text-sm">
      <span className="mb-1 block text-ink-secondary">{label}</span>
      {children}
      {hint ? (
        <span className="mt-1 block text-xs text-muted">{hint}</span>
      ) : null}
    </label>
  );
}

export type Notice = {
  tone: "ok" | "error";
  text: string;
  link?: {
    href: string;
    label: string;
    onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  };
} | null;

export function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <p
      role={notice.tone === "error" ? "alert" : "status"}
      className={`font-display text-sm ${notice.tone === "error" ? "font-medium text-danger" : "text-ink-secondary"}`}
    >
      {notice.tone === "error" && !notice.text.startsWith("Not done:")
        ? "Not done: "
        : ""}
      {notice.text}
      {notice.link ? (
        <>
          {" "}
          {notice.link.href.startsWith("#") ? (
            <a
              href={notice.link.href}
              onClick={notice.link.onClick}
              className={linkClass}
            >
              {notice.link.label}
            </a>
          ) : (
            <Link
              href={notice.link.href}
              onClick={notice.link.onClick}
              className={linkClass}
            >
              {notice.link.label}
            </Link>
          )}
        </>
      ) : null}
    </p>
  );
}

export function Tabs({
  label,
  items,
}: {
  label: string;
  items: Array<{
    href: string;
    label: string;
    active: boolean;
    count?: number | null;
  }>;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={[
            "rounded-md px-3 py-2 font-display text-sm font-medium",
            item.active
              ? "bg-primary-subtle text-primary"
              : "text-ink-secondary hover:bg-surface hover:text-ink",
          ].join(" ")}
        >
          {item.label}
          {item.count != null ? (
            <span className="ml-1.5 tabular-nums text-muted">{item.count}</span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="font-display text-sm text-ink-secondary">{children}</p>;
}

export function money(amount: number | null | undefined): string {
  return typeof amount === "number"
    ? amount.toLocaleString("en-US", { style: "currency", currency: "USD" })
    : "—";
}

export function when(at: number): string {
  return new Date(at).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function Table({
  head,
  children,
}: {
  head: string[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left font-display text-sm tabular-nums">
        <thead className="border-b border-border text-muted">
          <tr>
            {head.map((label) => (
              <th key={label} className="py-2 pr-4 font-medium last:pr-0">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Section({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

const BADGE_TONE = {
  positive: "bg-accent-subtle text-success-ink",
  neutral: "bg-surface-raised text-ink-secondary",
  caution: "bg-warning-bg text-warning-ink",
  info: "bg-primary-subtle text-primary",
  critical: "bg-danger-subtle text-danger",
} as const;

export function Badge({
  tone,
  title,
  ariaLabel,
  children,
}: {
  tone: keyof typeof BADGE_TONE;
  title?: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center whitespace-nowrap rounded-sm px-2 py-0.5 font-display text-xs font-medium ${BADGE_TONE[tone]}`}
    >
      {ariaLabel ? (
        <>
          <span aria-hidden="true">{children}</span>
          <span className="sr-only">{ariaLabel}</span>
        </>
      ) : (
        children
      )}
    </span>
  );
}

const PRODUCT_STATUS = {
  active: { label: "Active", tone: "positive" },
  draft: { label: "Draft", tone: "neutral" },
  archived: { label: "Archived", tone: "caution" },
} as const;

export function ProductStatusBadge({
  status,
}: {
  status: keyof typeof PRODUCT_STATUS;
}) {
  const { label, tone } = PRODUCT_STATUS[status];
  return <Badge tone={tone}>{label}</Badge>;
}
