"use client";

import { type RefObject, useEffect, useState } from "react";

import { cn } from "@/lib/utils";

type StickyAddBarProps = {
  ctaRef: RefObject<HTMLElement | null>;
  endRef: RefObject<HTMLElement | null>;
  price: string;
  detail: string | null;
  children: React.ReactNode;
};

export function StickyAddBar({
  ctaRef,
  endRef,
  price,
  detail,
  children,
}: StickyAddBarProps) {
  const [ctaPassed, setCtaPassed] = useState(false);
  const [endReached, setEndReached] = useState(false);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const cta = ctaRef.current;
      const end = endRef.current;
      if (cta) setCtaPassed(cta.getBoundingClientRect().bottom < 0);
      if (end) setEndReached(end.getBoundingClientRect().top < window.innerHeight);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ctaRef, endRef]);

  const visible = ctaPassed && !endReached;

  return (
    <div
      aria-hidden={!visible}
      inert={!visible}
      className={cn(
        "fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t border-border bg-bg/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_oklch(0.22_0.025_230/0.08)] backdrop-blur md:hidden",
        "transition-[transform,opacity] duration-[var(--duration-normal)] ease-[var(--ease-out)] motion-reduce:transition-none",
        visible
          ? "translate-y-0 opacity-100"
          : "pointer-events-none translate-y-full opacity-0",
      )}
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 font-display">
          <p className="text-base font-semibold tabular-nums leading-tight text-ink">
            {price}
          </p>
          {detail ? (
            <p className="mt-0.5 truncate text-xs text-muted">{detail}</p>
          ) : null}
        </div>
        <div className="w-[11.5rem] shrink-0">{children}</div>
      </div>
    </div>
  );
}
