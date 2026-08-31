"use client";

import { SignOutButton } from "@clerk/nextjs";

export function StaffAccessDenied({
  surface,
  configured,
}: {
  surface: "merchandising" | "warehouse";
  configured: boolean;
}) {
  const title = configured
    ? "This account does not have access"
    : "Staff access is not configured";
  const body = configured
    ? `Sign in with a staff account to use ${surface}. Customer accounts stay on the storefront.`
    : `Set STAFF_EMAILS (or STAFF_CLERK_USER_IDS) for this app, then reload. ${
        surface === "merchandising" ? "Merchandising" : "The warehouse"
      } fails closed until that allowlist exists.`;

  return (
    <div className="mx-auto max-w-xl px-6 py-16">
      <p className="font-display text-sm font-medium text-primary">
        {surface === "merchandising" ? "Merchandising" : "Warehouse"}
      </p>
      <h1 className="mt-3 font-display text-3xl font-semibold text-ink">{title}</h1>
      <p className="mt-4 text-sm leading-6 text-ink-secondary">{body}</p>
      <div className="mt-6">
        <SignOutButton>
          <button
            type="button"
            className="h-10 rounded-md border border-border px-4 font-display text-sm font-medium text-ink"
          >
            Sign out
          </button>
        </SignOutButton>
      </div>
    </div>
  );
}
