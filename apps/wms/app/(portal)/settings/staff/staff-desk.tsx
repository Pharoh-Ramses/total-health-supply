"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import {
  Badge,
  Field,
  NoticeLine,
  Section,
  inputClass,
  linkClass,
  primaryButton,
  type Notice,
} from "@/components/ui";
import {
  inviteStaff,
  removeStaff,
  revokeStaffInvitation,
} from "@/lib/staff-actions";
import type { StaffResult, StaffRow } from "@/lib/staff";

const rowButton =
  "h-8 whitespace-nowrap rounded-md px-2 font-display text-xs font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink disabled:opacity-60";

function day(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

export function StaffDesk({ rows }: { rows: StaffRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  async function act(run: () => Promise<StaffResult>): Promise<boolean> {
    setBusy(true);
    setNotice(null);
    try {
      const result = await run();
      setNotice({ tone: result.ok ? "ok" : "error", text: result.text });
      if (result.ok) router.refresh();
      return result.ok;
    } catch {
      setNotice({ tone: "error", text: "The warehouse could not reach Clerk. Try again." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function onInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = String(new FormData(form).get("email") ?? "");
    if (await act(() => inviteStaff(email))) form.reset();
  }

  const members = rows.filter((row) => row.kind === "member").length;

  return (
    <div className="space-y-8">
      <Section title="Invite staff">
        <form onSubmit={onInvite} className="flex max-w-xl flex-wrap items-end gap-3">
          <div className="min-w-60 flex-1">
            <Field
              label="Work email"
              hint="They get an email with a link to create their warehouse sign-in."
            >
              <input
                name="email"
                type="email"
                required
                autoComplete="off"
                className={inputClass}
                placeholder="name@totalhealth.supply"
              />
            </Field>
          </div>
          <button className={`${primaryButton} mb-5`} disabled={busy}>
            Send invite
          </button>
        </form>
        <NoticeLine notice={notice} />
      </Section>

      <Section title={`Staff (${members})`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">Staff and pending invitations</caption>
            <thead className="border-b border-border text-muted">
              <tr>
                <th className="py-2 pr-4 font-medium">Person</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="hidden py-2 pr-4 font-medium sm:table-cell">Since</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.kind === "member" ? row.userId : row.invitationId}
                  className="border-b border-border"
                >
                  <td className="py-2.5 pr-4">
                    {row.kind === "member" ? (
                      <>
                        <span className="block font-medium text-ink">
                          {row.name}
                          {row.you ? (
                            <span className="font-normal text-muted"> (you)</span>
                          ) : null}
                        </span>
                        {row.name !== row.email ? (
                          <a className={`${linkClass} break-all text-xs`} href={`mailto:${row.email}`}>
                            {row.email}
                          </a>
                        ) : null}
                      </>
                    ) : (
                      <span className="break-all text-ink">{row.email}</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4">
                    {row.kind === "member" ? (
                      <Badge tone="positive">Active</Badge>
                    ) : (
                      <Badge tone="caution">Invited</Badge>
                    )}
                  </td>
                  <td className="hidden py-2.5 pr-4 tabular-nums text-ink-secondary sm:table-cell">
                    {day(row.since)}
                  </td>
                  <td className="py-2.5 text-right">
                    {row.kind === "invited" ? (
                      <button
                        type="button"
                        className={rowButton}
                        disabled={busy}
                        onClick={() => void act(() => revokeStaffInvitation(row.invitationId))}
                      >
                        Revoke
                      </button>
                    ) : row.you ? null : (
                      <button
                        type="button"
                        className={rowButton}
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Remove ${row.name} from the warehouse?`)) {
                            void act(() => removeStaff(row.userId));
                          }
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
