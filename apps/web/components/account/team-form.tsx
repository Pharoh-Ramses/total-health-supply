"use client";
import { useActionState } from "react";
import {
  inviteAccountUser,
  removeAccountUser,
  type AccountActionState,
} from "@/app/actions/account";
const initial: AccountActionState = { kind: "idle", message: "" };
export function InviteForm({ approved }: { approved: boolean }) {
  const [state, action, pending] = useActionState(inviteAccountUser, initial);
  return (
    <form
      action={action}
      className="rounded-xl border border-border bg-surface p-6"
    >
      <h2 className="font-display text-lg font-semibold">Invite a colleague</h2>
      <p className="mt-2 text-sm text-ink-secondary">
        They’ll have access to your practice’s orders, products, and team.
      </p>
      <label className="mt-5 block text-sm" htmlFor="invite-email">
        Work email
      </label>
      <div className="mt-2 flex flex-wrap gap-3">
        <input
          id="invite-email"
          name="email"
          type="email"
          required
          disabled={!approved || pending}
          className="min-w-0 flex-1 rounded-md border border-border bg-bg p-3"
          placeholder="colleague@practice.com"
        />
        <button
          disabled={!approved || pending}
          className="rounded-md bg-primary px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Sending…" : "Send invitation"}
        </button>
      </div>
      {!approved && (
        <p className="mt-3 text-sm text-muted">
          Your practice needs approval before you can invite colleagues.
        </p>
      )}
      <p
        role={state.kind === "error" ? "alert" : "status"}
        className="mt-3 text-sm"
      >
        {state.message}
      </p>
    </form>
  );
}
export function RemoveTeamMember({ email }: { email: string }) {
  const [state, action, pending] = useActionState(removeAccountUser, initial);
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!window.confirm(`Remove ${email} from your practice?`))
          event.preventDefault();
      }}
    >
      <input name="email" type="hidden" value={email} />
      <button
        disabled={pending}
        className="text-sm text-primary hover:underline disabled:opacity-50"
      >
        {pending ? "Removing…" : "Remove"}
      </button>
      <p
        role={state.kind === "error" ? "alert" : "status"}
        className="mt-2 text-xs"
      >
        {state.message}
      </p>
    </form>
  );
}
