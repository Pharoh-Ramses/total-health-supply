"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { requestToJoinAction } from "@/app/actions/members";
import { Button } from "@/components/ui/button";

export type DomainMatch = {
  clientId: string;
  name: string;
  city?: string;
  state?: string;
};

/**
 * Shown after sign-up when the shopper's verified email domain matches one or
 * more approved practices. Nothing is sent until the shopper chooses a
 * practice to ask to join or starts a new application.
 */
export function DomainMatchChoice({
  matches,
  email,
}: {
  matches: ReadonlyArray<DomainMatch>;
  email: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function askToJoin(clientId: string) {
    setError(null);
    setJoiningId(clientId);
    startTransition(async () => {
      const result = await requestToJoinAction(clientId);
      if (result.ok) {
        router.refresh();
        return;
      }
      setJoiningId(null);
      if (result.refusal.code === "already_member") {
        router.push("/account");
        return;
      }
      setError(result.refusal.message);
    });
  }

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="domain-matches-heading"
        className="rounded-xl border border-border bg-surface p-5 sm:p-6"
      >
        <h2 id="domain-matches-heading" className="text-base font-semibold text-ink">
          Join an existing practice
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
          {email ? (
            <>
              We found {matches.length === 1 ? "a practice" : "practices"} on Total Health Supply using{" "}
              <span className="font-medium text-ink [overflow-wrap:anywhere]">{email.split("@")[1]}</span>. Our team
              will confirm your request before linking your account.
            </>
          ) : (
            "Choose your practice to send an access request. Our team will confirm it before linking your account."
          )}
        </p>

        <ul className="mt-4 space-y-3">
          {matches.map((practice) => {
            const location = [practice.city, practice.state].filter(Boolean).join(", ");
            const busy = pending && joiningId === practice.clientId;
            return (
              <li
                key={practice.clientId}
                className="flex flex-col gap-3 rounded-lg border border-border bg-bg p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{practice.name}</p>
                  {location ? <p className="mt-0.5 text-xs text-ink-secondary">{location}</p> : null}
                </div>
                <Button
                  type="button"
                  disabled={pending}
                  className="min-h-11 shrink-0"
                  onClick={() => askToJoin(practice.clientId)}
                >
                  {busy ? "Sending…" : "Ask to join"}
                  <span className="sr-only"> {practice.name}</span>
                </Button>
              </li>
            );
          })}
        </ul>

        {error ? (
          <p role="alert" className="mt-4 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </section>

      <section
        aria-labelledby="new-practice-heading"
        className="flex flex-col gap-4 rounded-xl border border-border bg-bg p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
      >
        <div className="min-w-0">
          <h2 id="new-practice-heading" className="text-base font-semibold text-ink">
            Apply for a new practice
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
            Not part of {matches.length === 1 ? matches[0].name : "these practices"}? Set up a separate practice
            membership.
          </p>
        </div>
        <Link
          href="/welcome?new=1"
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-border-strong bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-surface-raised"
        >
          Apply for a new practice
        </Link>
      </section>
    </div>
  );
}
