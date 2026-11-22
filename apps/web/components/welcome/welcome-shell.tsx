import Link from "next/link";
import type { ReactNode } from "react";

import { WELCOME_STEPS, type WelcomeStep } from "@/lib/members/onboarding";
import { cn } from "@/lib/utils";

type WelcomeShellProps = {
  step: WelcomeStep;
  stepLinks?: Partial<Record<WelcomeStep, string>>;
  title: string;
  description?: ReactNode;
  children: ReactNode;
};

export function WelcomeShell({ step, stepLinks, title, description, children }: WelcomeShellProps) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 lg:py-14">
      <WelcomeProgress current={step} stepLinks={stepLinks} />
      <header className="mt-8 border-b border-border pb-6">
        <h1 className="font-display text-[clamp(1.75rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.02em] text-balance text-ink">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-pretty text-sm leading-relaxed text-ink-secondary">{description}</p>
        ) : null}
      </header>
      <div className="mt-8">{children}</div>
    </div>
  );
}

function WelcomeProgress({
  current,
  stepLinks,
}: {
  current: WelcomeStep;
  stepLinks?: Partial<Record<WelcomeStep, string>>;
}) {
  const currentIndex = WELCOME_STEPS.findIndex((entry) => entry.step === current);

  return (
    <nav aria-label="Membership steps">
      <ol className="grid grid-cols-3 gap-2 sm:gap-3">
        {WELCOME_STEPS.map((entry, index) => {
          const state = index < currentIndex ? "done" : index === currentIndex ? "current" : "next";
          const href = state === "current" ? undefined : stepLinks?.[entry.step];
          const content = (
            <>
              <span
                aria-hidden
                className={cn(
                  "block h-1 rounded-full transition-colors",
                  state === "next"
                    ? href
                      ? "bg-border group-hover:bg-primary/50"
                      : "bg-border"
                    : "bg-primary",
                )}
              />
              <span
                className={cn(
                  "mt-2 block font-display text-xs leading-snug sm:text-sm",
                  state === "current"
                    ? "font-semibold text-ink"
                    : href
                      ? "text-ink-secondary transition-colors group-hover:text-ink"
                      : "text-muted",
                )}
              >
                <span className="tabular-nums">{index + 1}.</span> {entry.label}
                {state === "done" ? <span className="sr-only"> (done)</span> : null}
              </span>
            </>
          );

          return (
            <li key={entry.step} aria-current={state === "current" ? "step" : undefined}>
              {href ? (
                <Link href={href} className="group block rounded-sm">
                  {content}
                </Link>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
