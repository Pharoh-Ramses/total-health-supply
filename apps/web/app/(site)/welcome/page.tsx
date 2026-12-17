import Link from "next/link";
import { redirect } from "next/navigation";

import { PersonalShoppingLinks } from "@/components/account/returning-customer";
import { WhatHappensNext } from "@/components/membership/what-happens-next";
import { DomainMatchChoice } from "@/components/welcome/domain-match-choice";
import { PracticeForm } from "@/components/welcome/practice-form";
import { WelcomeShell } from "@/components/welcome/welcome-shell";
import { getAuthUser } from "@/lib/auth";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import { TURNAROUND, welcomeRedirect } from "@/lib/members/onboarding";
import { businessToday } from "@/lib/members/prescription";
import {
  getDomainMatches,
  getLicenseUploadsAvailable,
  getMemberStatus,
  getSalespeople,
} from "@/lib/members/queries";

type PageProps = { searchParams: Promise<{ edit?: string; new?: string }> };

export default async function WelcomePracticePage({ searchParams }: PageProps) {
  const [{ edit, new: startNew }, user] = await Promise.all([
    searchParams,
    getAuthUser(),
    getCustomerSession(),
  ]);
  const status = await getMemberStatus();
  const to = welcomeRedirect("practice", status, {
    edit: edit === "1",
    startNew: startNew === "1",
  });
  if (to) redirect(to);

  if (status.kind === "join_requested" && startNew !== "1") {
    return (
      <WelcomeShell
        step="practice"
        notice={<PersonalShoppingLinks />}
        title="Access request sent"
        description="We sent your request to join an existing practice on Total Health Supply."
      >
        <div className="rounded-xl border border-border bg-surface p-6">
          <p className="font-display text-sm font-medium text-ink">
            We sent an access request for:
          </p>
          <ul className="mt-3 space-y-2">
            {status.practices.map((practice) => (
              <li
                key={practice.clientId}
                className="rounded-lg border border-border bg-bg px-4 py-3 font-display text-sm font-semibold text-ink"
              >
                {practice.name}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
            Our team will confirm your email and link you to your practice, {TURNAROUND}. We&apos;ll email you once
            your access is ready.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/account"
              className="inline-flex h-12 items-center justify-center rounded-md bg-primary px-6 font-display text-base font-medium text-bg transition-colors hover:bg-primary-hover"
            >
              Go to your account
            </Link>
            <Link
              href="/welcome?new=1"
              className="inline-flex h-12 items-center rounded-md px-4 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-bg hover:text-ink"
            >
              Applying for a different practice?
            </Link>
          </div>
        </div>
      </WelcomeShell>
    );
  }

  if (status.kind === "none" && startNew !== "1") {
    const matches = await getDomainMatches();
    if (matches.length > 0) {
      return (
        <WelcomeShell
          step="practice"
          notice={<PersonalShoppingLinks />}
          title="Your email matches a practice we work with"
          description="Choose a practice to ask to join, or apply for a new practice. Nothing is sent until you choose."
        >
          <DomainMatchChoice matches={matches} email={user?.primaryEmailAddress?.emailAddress ?? null} />
        </WelcomeShell>
      );
    }
  }

  const [salespeople, uploadsAvailable] = await Promise.all([getSalespeople(), getLicenseUploadsAvailable()]);
  const editing = status.kind === "member" ? status.signup : null;
  const reapply = status.kind === "member" && status.client.membership === "declined";
  const declinedReason = reapply ? status.client.declineReason : null;
  const defaultContactName = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  const approved = status.kind === "member" && status.client.membership === "approved";
  const stepLinks =
    status.kind === "member" && status.client.membership !== "approved"
      ? { products: "/welcome/products", pricing: "/welcome/pricing" }
      : undefined;

  return (
    <WelcomeShell
      step="practice"
      stepLinks={stepLinks}
      notice={editing ? undefined : <PersonalShoppingLinks />}
      title={
        reapply
          ? "Update and reapply"
          : editing
            ? "Edit practice details"
            : "Tell us about your practice"
      }
      description={
        reapply
          ? "Update your practice details and submit again for review."
          : editing
            ? "Update what you told us when you joined."
            : "Membership is free. These details set up your practice so you can save products and request your pricing."
      }
      aside={approved ? undefined : <WhatHappensNext email={user?.primaryEmailAddress?.emailAddress ?? null} />}
    >
      <PracticeForm
        salespeople={salespeople}
        editing={editing}
        defaultContactName={defaultContactName}
        declinedReason={declinedReason}
        resubmit={reapply}
        licenses={status.kind === "member" ? status.rx.licenses : []}
        membership={status.kind === "member" ? status.client.membership : "pending"}
        today={businessToday()}
        uploadsAvailable={uploadsAvailable}
      />
    </WelcomeShell>
  );
}
