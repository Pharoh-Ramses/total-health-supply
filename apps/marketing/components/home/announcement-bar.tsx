"use client";

import { AppAnchor } from "@/components/app-anchor";
import { useId, useState, useSyncExternalStore } from "react";

import type { HomepageAnnouncement } from "@/lib/content/homepage-types";

const STORAGE_KEY = "ths-announcement-dismissed";

function subscribeToStorage(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

function readDismissed(): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

type AnnouncementBarProps = {
  announcement: HomepageAnnouncement;
};

export function AnnouncementBar({ announcement }: AnnouncementBarProps) {
  const labelId = useId();
  const storedDismissed = useSyncExternalStore(
    subscribeToStorage,
    readDismissed,
    () => null,
  );
  const [dismissedLocally, setDismissedLocally] = useState(false);

  const visible =
    announcement.enabled &&
    Boolean(announcement.text) &&
    !dismissedLocally &&
    (!announcement.dismissible || storedDismissed !== announcement.text);

  if (!visible) return null;

  function dismiss() {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, announcement.text);
    } catch {
      // Ignore storage failures (private mode, etc.)
    }
    setDismissedLocally(true);
  }

  const href = announcement.ctaHref?.trim() || null;

  return (
    <div
      className="border-b border-primary/20 bg-primary text-bg"
      role="region"
      aria-labelledby={labelId}
    >
      <div className="mx-auto flex w-full max-w-7xl items-center gap-3 px-6 py-2.5">
        <p
          id={labelId}
          className="min-w-0 flex-1 font-display text-sm font-medium leading-snug"
        >
          <span className="mr-2 inline-block rounded-sm bg-ink/20 px-1.5 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wide">
            Promo
          </span>
          {announcement.text}
          {href && (
            <>
              {" "}
              <AppAnchor
                href={href}
                className="font-semibold underline underline-offset-2 transition-opacity hover:opacity-90"
              >
                {announcement.ctaLabel}
              </AppAnchor>
            </>
          )}
        </p>
        {announcement.dismissible && (
          <button
            type="button"
            onClick={dismiss}
            className="-my-2 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-bg/80 transition-colors hover:bg-bg/10 hover:text-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bg"
            aria-label="Dismiss announcement"
          >
            <svg
              className="size-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden
            >
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
