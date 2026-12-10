import Link from "next/link";
import type { ReactNode } from "react";

import { AccountIcon } from "@/components/account/account-icon";
import { PrescriptionAccess, ReasonNote, type RxRequestDefaults } from "@/components/membership/prescription-access";
import { Badge } from "@/components/ui/badge";
import { TURNAROUND, type Member } from "@/lib/members/onboarding";
import { formatAt, RX_STEP_ID, rxRows, rxSummary, TONE_BADGE, type StepTone } from "@/lib/members/prescription";
import { cn } from "@/lib/utils";

type MembershipTrackerProps = {
  member: Member;
  email: string;
  /** Only the person whose signup created the practice may edit it and reapply. */
  canEditPractice: boolean;
  today: string;
  uploadsAvailable: boolean;
  requestDefaults: RxRequestDefaults;
};

const REVIEW: Record<Member["client"]["membership"], { tone: StepTone; label: string }> = {
  pending: { tone: "current", label: "In review" },
  approved: { tone: "done", label: "Approved" },
  declined: { tone: "danger", label: "Declined" },
};

/** Where the application stands: received, membership review, then prescription access per state. */
export function MembershipTracker({
  member,
  email,
  canEditPractice,
  today,
  uploadsAvailable,
  requestDefaults,
}: MembershipTrackerProps) {
  const { client, rx } = member;
  const review = REVIEW[client.membership];
  const prescription = rxSummary(rxRows(rx.licenses, client.membership, today), rx.standing.todo);

  return (
    <section aria-labelledby="membership-status" className="rounded-xl border border-border bg-bg p-5 sm:p-6">
      <h2 id="membership-status" className="font-display text-lg font-semibold text-ink">
        Membership status
      </h2>
      <p className="mt-1 font-display text-sm text-ink-secondary">
        We email you at <span className="font-medium text-ink [overflow-wrap:anywhere]">{email}</span> at each step.
      </p>

      <ol className="mt-6">
        {client.receivedAt !== null ? (
          <Step tone="done" title="Application received" label="Received">
            <p>{formatAt(client.receivedAt)}</p>
          </Step>
        ) : null}

        <Step tone={review.tone} title="Membership review" label={review.label}>
          {client.membership === "pending" ? (
            <>
              <p>
                In review since {formatAt(client.membershipAt)}. Our team reviews each application, {TURNAROUND}.
              </p>
              <p className="mt-2">
                While you wait, you can save products and request pricing.{" "}
                <Link
                  href="/account/products"
                  className="font-medium text-primary hover:underline"
                >
                  Save products
                </Link>
              </p>
            </>
          ) : client.membership === "approved" ? (
            <p>Approved on {formatAt(client.membershipAt)}.</p>
          ) : (
            <>
              <p>Declined on {formatAt(client.membershipAt)}.</p>
              {client.declineReason ? <ReasonNote reason={client.declineReason} /> : null}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                {canEditPractice ? (
                  <Link
                    href="/welcome?edit=1"
                    className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 font-medium text-bg transition-colors hover:bg-primary-hover"
                  >
                    Update details &amp; reapply
                  </Link>
                ) : null}
                <Link
                  href="/contact"
                  className="inline-flex min-h-11 items-center font-medium text-ink-secondary hover:text-ink hover:underline"
                >
                  Contact customer care
                </Link>
              </div>
            </>
          )}
        </Step>

        <Step
          tone={prescription.tone}
          title="Prescription access"
          label={prescription.label}
          headingId={RX_STEP_ID}
          last
        >
          <PrescriptionAccess
            licenses={rx.licenses}
            todo={rx.standing.todo}
            membership={client.membership}
            today={today}
            email={email}
            canReapply={canEditPractice}
            uploadsAvailable={uploadsAvailable}
            defaults={requestDefaults}
          />
        </Step>
      </ol>
    </section>
  );
}

function Step({
  tone,
  title,
  label,
  headingId,
  last = false,
  children,
}: {
  tone: StepTone;
  title: string;
  label: string;
  /** Lets a link elsewhere land on this step. */
  headingId?: string;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <li className={cn("relative pl-11", !last && "pb-7")}>
      {!last ? <span aria-hidden className="absolute bottom-0 left-[13px] top-8 w-px bg-border" /> : null}
      <Marker tone={tone} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3
          id={headingId}
          data-arrival={headingId !== undefined || undefined}
          className="scroll-mt-24 rounded-sm font-display text-base font-semibold text-ink outline-none focus:ring-2 focus:ring-primary/60 focus:ring-offset-2 focus:ring-offset-bg"
        >
          {title}
        </h3>
        <Badge variant={TONE_BADGE[tone]}>{label}</Badge>
      </div>
      <div className="mt-1.5 font-display text-sm leading-relaxed text-ink-secondary">{children}</div>
    </li>
  );
}

function Marker({ tone }: { tone: StepTone }) {
  return (
    <span
      aria-hidden
      className={cn(
        "absolute left-0 top-0 flex size-7 items-center justify-center rounded-full border",
        tone === "done" && "border-transparent bg-accent text-bg",
        tone === "current" && "border-primary bg-primary-subtle",
        tone === "warning" && "border-warning-ink/40 bg-warning-bg text-warning-ink",
        tone === "danger" && "border-danger/40 bg-danger-subtle text-danger",
        tone === "idle" && "border-border-strong bg-bg",
      )}
    >
      {tone === "done" ? (
        <AccountIcon name="check" className="size-4" />
      ) : tone === "current" ? (
        <span className="size-2.5 rounded-full bg-primary" />
      ) : tone === "idle" ? null : (
        <AccountIcon name="alert" className="size-4" />
      )}
    </span>
  );
}
