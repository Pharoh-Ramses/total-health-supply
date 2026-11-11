"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type FormEvent } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { BackLink } from "@/components/panels";
import {
  Badge,
  Field,
  NoticeLine,
  PageHeader,
  inputClass,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

type Salesperson = FunctionReturnType<typeof api.salespeople.list>[number];

const cell = "py-2.5 pr-4";
const rowButton =
  "h-8 whitespace-nowrap rounded-md px-2 font-display text-xs font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink disabled:opacity-60";

function fieldsOf(form: HTMLFormElement): { name: string; email?: string } {
  const data = new FormData(form);
  const email = String(data.get("email") ?? "").trim();
  return {
    name: String(data.get("name") ?? ""),
    ...(email === "" ? {} : { email }),
  };
}

export default function SalespeoplePage() {
  const people = useQuery(api.salespeople.list, {});
  const command = useCommand();
  const [editing, setEditing] = useState<Id<"salespeople"> | null>(null);

  async function onAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = fieldsOf(form);
    const outcome = await command.run("salesperson.save", fields, (id) =>
      people?.some((person) => person._id === id)
        ? `${fields.name.trim()} was already on the list. Updated that entry.`
        : `Added ${fields.name.trim()}.`,
    );
    if (outcome.ok) form.reset();
  }

  async function onEdit(
    event: FormEvent<HTMLFormElement>,
    salespersonId: Id<"salespeople">,
  ) {
    event.preventDefault();
    const outcome = await command.run(
      "salesperson.save",
      { salespersonId, ...fieldsOf(event.currentTarget) },
      () => "Saved.",
    );
    if (outcome.ok) setEditing(null);
  }

  function setActive(person: Salesperson, active: boolean) {
    void command.run(
      "salesperson.setActive",
      { salespersonId: person._id, active },
      () =>
        active
          ? `${person.name} is back on the shop's list.`
          : `Archived ${person.name}. The clients they brought keep the attribution.`,
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <BackLink href="/settings">Settings</BackLink>
        <div className="mt-2">
          <PageHeader title="Salespeople">
            The sales team a practice picks from when it joins on the shop.
            Archive someone who left instead of removing them, so the clients
            they brought stay attributed.
          </PageHeader>
        </div>
      </div>

      <form
        onSubmit={onAdd}
        className="flex flex-wrap items-end gap-3 rounded-lg bg-surface p-4"
      >
        <div className="min-w-48 flex-1">
          <Field label="Name">
            <input
              name="name"
              required
              autoComplete="off"
              className={inputClass}
            />
          </Field>
        </div>
        <div className="min-w-56 flex-1">
          <Field label="Email (optional)">
            <input
              name="email"
              type="email"
              autoComplete="off"
              spellCheck={false}
              placeholder="name@totalhealthsupply.com"
              className={inputClass}
            />
          </Field>
        </div>
        <button className={primaryButton} disabled={command.busy}>
          Add salesperson
        </button>
      </form>

      <NoticeLine notice={command.notice} />

      {people === undefined ? (
        <p className="font-display text-sm text-ink-secondary">
          Loading salespeople…
        </p>
      ) : people.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm">
          <p className="text-ink">No salespeople yet.</p>
          <p className="mt-1 text-ink-secondary">
            Add the sales team so a joining practice can name who it talked to.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">Salespeople</caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Name
                </th>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Email
                </th>
                <th scope="col" className="py-2.5 pr-4 text-right font-medium">
                  Clients attributed
                </th>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Status
                </th>
                <th scope="col" className="py-2.5 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {people.map((person) =>
                editing === person._id ? (
                  <EditRow
                    key={person._id}
                    person={person}
                    busy={command.busy}
                    onSubmit={(event) => onEdit(event, person._id)}
                    onCancel={() => setEditing(null)}
                  />
                ) : (
                  <tr
                    key={person._id}
                    className={`border-b border-border ${person.active ? "" : "text-ink-secondary"}`}
                  >
                    <td className={`${cell} font-medium`}>{person.name}</td>
                    <td className={`${cell} break-all`}>
                      {person.email ?? <span className="text-muted">—</span>}
                    </td>
                    <td className={`${cell} text-right tabular-nums`}>
                      {person.clientCount.toLocaleString()}
                    </td>
                    <td className={cell}>
                      <ActiveBadge active={person.active} />
                    </td>
                    <td className="py-2.5 text-right">
                      <span className="inline-flex gap-1">
                        <button
                          type="button"
                          className={rowButton}
                          disabled={command.busy}
                          aria-label={`Edit ${person.name}`}
                          onClick={() => {
                            command.setNotice(null);
                            setEditing(person._id);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={rowButton}
                          disabled={command.busy}
                          aria-label={`${person.active ? "Archive" : "Restore"} ${person.name}`}
                          onClick={() => setActive(person, !person.active)}
                        >
                          {person.active ? "Archive" : "Restore"}
                        </button>
                      </span>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ActiveBadge({ active }: { active: boolean }) {
  return active ? (
    <Badge tone="positive">Active</Badge>
  ) : (
    <Badge tone="neutral">Archived</Badge>
  );
}

function EditRow({
  person,
  busy,
  onSubmit,
  onCancel,
}: {
  person: Salesperson;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const form = `salesperson-${person._id}`;
  return (
    <tr
      className="border-b border-border bg-surface align-top"
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
    >
      <td className={cell}>
        <input
          form={form}
          name="name"
          required
          autoFocus
          aria-label="Name"
          defaultValue={person.name}
          className={inputClass}
        />
      </td>
      <td className={cell}>
        <input
          form={form}
          name="email"
          type="email"
          spellCheck={false}
          aria-label="Email"
          defaultValue={person.email ?? ""}
          className={inputClass}
        />
      </td>
      <td className={`${cell} text-right tabular-nums`}>
        {person.clientCount.toLocaleString()}
      </td>
      <td className={cell}>
        <ActiveBadge active={person.active} />
      </td>
      <td className="py-2.5">
        <form id={form} onSubmit={onSubmit} className="flex justify-end gap-2">
          <button type="button" className={secondaryButton} onClick={onCancel}>
            Cancel
          </button>
          <button className={primaryButton} disabled={busy}>
            Save
          </button>
        </form>
      </td>
    </tr>
  );
}
