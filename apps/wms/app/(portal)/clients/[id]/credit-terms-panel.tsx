"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { CardNotice, Panel, Stat } from "@/components/panels";
import { useToday } from "@/components/rx-review";
import { useStaffName } from "@/components/staff-directory";
import {
  Badge,
  Field,
  inputClass,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { calendarDay } from "@/lib/rx-approval";
import { day, type Detail } from "./table";

function centsToDollarsInput(cents: number): string {
  const dollars = cents / 100;
  return Number.isInteger(dollars) ? String(dollars) : dollars.toFixed(2);
}

function parseDollarsToCents(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Math.round(Number(cleaned) * 100);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function CreditTermsPanel({ data }: { data: Detail }) {
  const command = useCommand();
  const nameOf = useStaffName();
  const today = useToday();
  const { defaults, terms, ledger } = data.creditTerms;
  const approved = data.membership?.status === "approved";

  const [editing, setEditing] = useState(false);
  const [limitDollars, setLimitDollars] = useState(() =>
    centsToDollarsInput(terms?.limitCents ?? defaults.limitCents),
  );
  const [netDays, setNetDays] = useState(() =>
    String(terms?.netDays ?? defaults.netDays),
  );
  const [note, setNote] = useState(() => terms?.note ?? "");

  function openEditor() {
    command.setNotice(null);
    setLimitDollars(
      centsToDollarsInput(terms?.limitCents ?? defaults.limitCents),
    );
    setNetDays(String(terms?.netDays ?? defaults.netDays));
    setNote(terms?.note ?? "");
    setEditing(true);
  }

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const limitCents = parseDollarsToCents(limitDollars);
    if (limitCents === null) {
      command.setNotice({
        tone: "error",
        text: "Enter a credit limit in dollars, like 5000.",
      });
      return;
    }
    const parsedDays = Number(netDays.trim());
    if (!Number.isSafeInteger(parsedDays) || parsedDays < 1 || parsedDays > 180) {
      command.setNotice({
        tone: "error",
        text: "Enter net days as a whole number from 1 to 180.",
      });
      return;
    }
    const ok = await command.run(
      "client.setCreditTerms",
      {
        clientId: data._id,
        status: "active",
        limitCents,
        netDays: parsedDays,
        note: note.trim() || undefined,
      },
      () =>
        `Net ${parsedDays} terms active with a ${money(limitCents / 100)} credit limit.`,
    );
    if (ok) setEditing(false);
  }

  const statusBadge =
    terms?.status === "active" ? (
      <Badge tone="positive">Net {terms.netDays} active</Badge>
    ) : terms?.status === "paused" ? (
      <Badge tone="caution">Net {terms.netDays} paused</Badge>
    ) : terms?.status === "revoked" ? (
      <Badge tone="neutral">Net {terms.netDays} revoked</Badge>
    ) : (
      <Badge tone="neutral">No Net 30 terms</Badge>
    );

  return (
    <Panel
      title="Payment terms"
      description="Approved clients with Net 30 terms ship before payment arrives and pay by bank transfer within their due window, up to their credit limit."
    >
      <div className="space-y-4 px-5 pb-5 font-display text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {statusBadge}
            {ledger.pastDueCount > 0 ? (
              <Badge tone="caution">
                {ledger.pastDueCount === 1
                  ? "1 past-due invoice"
                  : `${ledger.pastDueCount} past-due invoices`}
              </Badge>
            ) : null}
            {terms ? (
              <span className="text-xs text-muted">
                Updated {day(terms.updatedAt)} by {nameOf(terms.updatedBy)}
              </span>
            ) : null}
          </div>
          {!editing && approved ? (
            <div className="flex flex-wrap gap-2">
              {terms?.status === "active" ? (
                <>
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={command.busy}
                    onClick={openEditor}
                  >
                    Edit limit
                  </button>
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={command.busy}
                    onClick={() =>
                      command.run(
                        "client.setCreditTerms",
                        {
                          clientId: data._id,
                          status: "paused",
                          limitCents: terms.limitCents,
                          netDays: terms.netDays,
                          note: terms.note,
                        },
                        () => "Net 30 terms paused.",
                      )
                    }
                  >
                    Pause
                  </button>
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={command.busy}
                    onClick={() =>
                      command.run(
                        "client.setCreditTerms",
                        {
                          clientId: data._id,
                          status: "revoked",
                          limitCents: terms.limitCents,
                          netDays: terms.netDays,
                          note: terms.note,
                        },
                        () => "Net 30 terms revoked.",
                      )
                    }
                  >
                    Revoke
                  </button>
                </>
              ) : terms?.status === "paused" ? (
                <>
                  <button
                    type="button"
                    className={primaryButton}
                    disabled={command.busy}
                    onClick={() =>
                      command.run(
                        "client.setCreditTerms",
                        {
                          clientId: data._id,
                          status: "active",
                          limitCents: terms.limitCents,
                          netDays: terms.netDays,
                          note: terms.note,
                        },
                        () => `Net ${terms.netDays} terms resumed.`,
                      )
                    }
                  >
                    Resume Net {terms.netDays}
                  </button>
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={command.busy}
                    onClick={openEditor}
                  >
                    Edit limit
                  </button>
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={command.busy}
                    onClick={() =>
                      command.run(
                        "client.setCreditTerms",
                        {
                          clientId: data._id,
                          status: "revoked",
                          limitCents: terms.limitCents,
                          netDays: terms.netDays,
                          note: terms.note,
                        },
                        () => "Net 30 terms revoked.",
                      )
                    }
                  >
                    Revoke
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={primaryButton}
                  disabled={command.busy}
                  onClick={openEditor}
                >
                  Enable Net {defaults.netDays}
                </button>
              )}
            </div>
          ) : null}
        </div>

        <CardNotice notice={command.notice} />

        {!approved ? (
          <p className="text-ink-secondary">
            Approve this client&apos;s membership before enabling Net{" "}
            {defaults.netDays} terms.
          </p>
        ) : null}

        {(terms && terms.status !== "revoked") || ledger.openOrderCount > 0 ? (
          <dl className="grid grid-cols-2 gap-4 rounded-lg bg-surface px-4 py-3 sm:grid-cols-3">
            <Stat
              label="Credit limit"
              value={
                terms ? money(terms.limitCents / 100) : "—"
              }
            />
            <Stat
              label="Unpaid Net 30 balance"
              value={money(ledger.unpaidCents / 100)}
            />
            <Stat
              label="Available credit"
              value={
                terms ? money(ledger.availableCents / 100) : "—"
              }
            />
          </dl>
        ) : null}

        {terms?.note ? (
          <p className="text-xs text-ink-secondary">Note: {terms.note}</p>
        ) : null}

        {editing ? (
          <form
            onSubmit={onSave}
            className="space-y-4 rounded-lg border border-border bg-surface p-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Credit limit (USD)">
                <input
                  name="limitDollars"
                  type="text"
                  inputMode="decimal"
                  required
                  value={limitDollars}
                  onChange={(event) => setLimitDollars(event.target.value)}
                  className={inputClass}
                  placeholder={centsToDollarsInput(defaults.limitCents)}
                />
              </Field>
              <Field label="Due window (days)">
                <input
                  name="netDays"
                  type="number"
                  min={1}
                  max={180}
                  step={1}
                  required
                  value={netDays}
                  onChange={(event) => setNetDays(event.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
            <Field label="Internal note (optional)">
              <input
                name="note"
                type="text"
                maxLength={500}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className={inputClass}
                placeholder="Approved test limit, credit check date, etc."
              />
            </Field>
            <p className="text-xs text-muted">
              Standard test defaults: Net {defaults.netDays} with a{" "}
              {money(defaults.limitCents / 100)} limit.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className={primaryButton}
                disabled={command.busy}
              >
                {command.busy
                  ? "Saving…"
                  : terms?.status === "active"
                    ? "Save terms"
                    : "Enable Net 30"}
              </button>
              <button
                type="button"
                className={secondaryButton}
                disabled={command.busy}
                onClick={() => {
                  command.setNotice(null);
                  setEditing(false);
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}

        {ledger.openOrders.length > 0 ? (
          <div className="space-y-2 border-t border-border pt-3">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted">
              Open Net 30 invoices ({ledger.openOrders.length})
            </h3>
            <ul className="divide-y divide-border">
              {ledger.openOrders.map((open) => (
                <li
                  key={open.storefrontOrderId}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/orders/${open.fulfillmentOrderId}`}
                      className={`${linkClass} tabular-nums`}
                    >
                      {open.orderNumber}
                    </Link>
                    {open.dueDay ? (
                      <span className="text-xs text-muted">
                        Due {calendarDay(open.dueDay, today)}
                      </span>
                    ) : null}
                    {open.pastDue ? (
                      <Badge tone="caution">Past due</Badge>
                    ) : null}
                  </div>
                  <span className="font-medium tabular-nums text-ink">
                    {money(open.total)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
