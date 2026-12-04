import Link from "next/link";
import type { ReactNode, Ref } from "react";

import { primaryButton, type Notice } from "@/components/ui";

export function BackLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 font-display text-sm text-muted hover:text-primary"
    >
      <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
        <path
          d="M10 3.5L5.5 8l4.5 4.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {children}
    </Link>
  );
}

export function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-bg">
      <div className="px-5 pb-4 pt-5">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {description ? (
          <p className="mt-1 max-w-[65ch] font-display text-sm text-ink-secondary">
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function SaveBar({
  label,
  dirty,
  busy,
  notice,
  disabled,
}: {
  label: string;
  dirty: boolean;
  busy: boolean;
  notice: Notice;
  disabled: boolean;
}) {
  const status =
    notice?.tone === "error" ? (
      <p role="alert" className="font-medium text-danger">
        {notice.text}
      </p>
    ) : dirty ? (
      <p className="text-ink-secondary">Unsaved changes</p>
    ) : notice ? (
      <p role="status" className="text-success-ink">
        {notice.text}
      </p>
    ) : null;
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 rounded-b-lg border-t border-border bg-surface px-5 py-3 font-display text-sm">
      <div className="mr-auto min-w-0" aria-live="polite">
        {status}
      </div>
      {dirty ? (
        <button
          type="reset"
          disabled={busy}
          className="h-10 rounded-md px-3 font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink disabled:opacity-60"
        >
          Discard
        </button>
      ) : null}
      <button
        type="submit"
        className={`${primaryButton} disabled:cursor-not-allowed ${dirty ? "" : "disabled:bg-surface-raised disabled:text-muted disabled:opacity-100"}`}
        disabled={disabled || busy || !dirty}
      >
        {busy ? "Saving…" : label}
      </button>
    </div>
  );
}

export function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-bg p-5">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Takes focus through `ref` when a parent moves focus to a result, so it can be focused without a tab stop. */
export function CardNotice({
  notice,
  inline,
  ref,
}: {
  notice: Notice;
  inline?: boolean;
  ref?: Ref<HTMLParagraphElement>;
}) {
  if (!notice) return null;
  return (
    <p
      ref={ref}
      tabIndex={-1}
      role={notice.tone === "error" ? "alert" : "status"}
      className={[
        "rounded-sm font-display text-sm",
        inline ? "" : "mt-3",
        notice.tone === "error"
          ? "font-medium text-danger"
          : "text-success-ink",
      ].join(" ")}
    >
      {notice.text}
    </p>
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink">
        {value}
      </dd>
    </div>
  );
}

export function Affixed({
  prefix,
  suffix,
  children,
}: {
  prefix?: string;
  suffix?: string;
  children: ReactNode;
}) {
  return (
    <span className="relative block">
      {prefix ? (
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
          {prefix}
        </span>
      ) : null}
      {children}
      {suffix ? (
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">
          {suffix}
        </span>
      ) : null}
    </span>
  );
}

export function PageSkeleton({ label }: { label: string }) {
  return (
    <div
      className="animate-pulse space-y-6"
      aria-busy="true"
      aria-label={label}
    >
      <div className="space-y-3">
        <div className="h-4 w-20 rounded-sm bg-surface-raised" />
        <div className="h-8 w-2/3 rounded-sm bg-surface-raised" />
        <div className="h-5 w-64 rounded-sm bg-surface-raised" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="h-[28rem] rounded-lg bg-surface" />
        <div className="h-64 rounded-lg bg-surface" />
      </div>
    </div>
  );
}
