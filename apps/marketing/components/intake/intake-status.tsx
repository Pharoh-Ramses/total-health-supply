import { forwardRef } from "react";

export const IntakeStatus = forwardRef<
  HTMLDivElement,
  { tone: "recorded" | "error"; message: string }
>(function IntakeStatus({ tone, message }, ref) {
  const recorded = tone === "recorded";
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role={recorded ? "status" : "alert"}
      aria-live={recorded ? "polite" : "assertive"}
      className={
        recorded
          ? "rounded-lg border border-border bg-bg px-6 py-10 focus:outline-none"
          : "rounded-md border border-danger/20 bg-danger-subtle px-4 py-3 focus:outline-none"
      }
    >
      <p className={recorded ? "font-display text-xl font-semibold text-ink" : "font-display text-sm text-danger"}>
        {recorded ? "Request recorded" : "Request not confirmed"}
      </p>
      <p className={recorded ? "mt-3 text-pretty text-sm text-ink-secondary" : "mt-2 text-pretty font-display text-sm text-danger"}>
        {message}
      </p>
    </div>
  );
});
