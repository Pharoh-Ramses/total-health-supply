import { forwardRef } from "react";

import { CONTACT_EMAIL, CONTACT_PHONE, CONTACT_PHONE_HREF } from "@/lib/contact-config";

export function CustomerCareLinks() {
  return (
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-primary underline underline-offset-4">
      <a className="inline-flex min-h-11 items-center" href={CONTACT_PHONE_HREF}>
        Call {CONTACT_PHONE}
      </a>
      <a className="inline-flex min-h-11 items-center break-all" href={`mailto:${CONTACT_EMAIL}`}>
        {CONTACT_EMAIL}
      </a>
    </div>
  );
}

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
      <p className={recorded ? "mt-3 break-words text-sm text-ink-secondary" : "mt-2 text-pretty font-display text-sm text-danger"}>
        {message}
      </p>
      <CustomerCareLinks />
    </div>
  );
});
