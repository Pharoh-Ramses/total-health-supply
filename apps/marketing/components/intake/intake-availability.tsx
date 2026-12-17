import type { PropsWithChildren } from "react";
import type { QuoteLine } from "@ths/backend/intake";

import { CustomerCareLinks } from "@/components/intake/intake-status";
import { hasIntakeConfiguration } from "@/lib/intake-server";

export function IntakeAvailability({ children, line }: PropsWithChildren<{ line?: QuoteLine }>) {
  if (hasIntakeConfiguration()) return children;
  return (
    <div className="rounded-lg border border-border bg-surface p-5 text-sm text-ink-secondary">
      <h3 className="font-display text-base font-semibold text-ink">
        Call or email customer care
      </h3>
      <p className="mt-2">
        Online requests are temporarily unavailable. We can help by phone or email.
      </p>
      {line ? (
        <p className="mt-3 break-words font-semibold text-ink">
          {[line.label, [line.quantity, line.unit].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      <CustomerCareLinks />
      <p className="mt-2">
        Please keep medical, insurance and bank details out of email.
      </p>
    </div>
  );
}
