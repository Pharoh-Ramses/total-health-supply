"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";

const views = ["open", "ordered", "received"] as const;
type ProcurementView = (typeof views)[number];

export default function PurchasingPage() {
  const [view, setView] = useState<ProcurementView>("open");
  const tasks = useQuery(api.procurement.list, { status: view });
  const markOrdered = useMutation(api.procurement.markOrdered);
  const markReceived = useMutation(api.procurement.markReceived);
  const saveNote = useMutation(api.procurement.saveNote);
  const [status, setStatus] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function run(taskId: string, action: () => Promise<void>) {
    setBusyId(taskId);
    setStatus(null);
    try {
      await action();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">Purchasing</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Open buys cover quantities QuickBooks could not. Marking a task received
          does not change warehouse on-hand or QuickBooks on-hand. Cancel an order
          from the order itself to cancel an open buy.
        </p>
      </div>

      <div className="flex flex-wrap gap-1" role="group" aria-label="Procurement status">
        {views.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => setView(value)}
            className={[
              "rounded-md px-3 py-2 font-display text-sm font-medium capitalize",
              view === value
                ? "bg-primary-subtle text-primary"
                : "text-ink-secondary hover:bg-surface hover:text-ink",
            ].join(" ")}
          >
            {value}
          </button>
        ))}
      </div>
      {status ? (
        <p role="status" className="font-display text-sm text-ink-secondary">
          {status}
        </p>
      ) : null}

      {tasks === undefined ? (
        <p className="font-display text-sm text-ink-secondary">Loading…</p>
      ) : tasks.length === 0 ? (
        <p className="font-display text-sm text-ink-secondary">No {view} purchasing tasks.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left font-display text-sm tabular-nums">
            <thead className="border-b border-border text-muted">
              <tr>
                <th className="py-2 pr-4 font-medium">Order</th>
                <th className="py-2 pr-4 font-medium">SKU</th>
                <th className="py-2 pr-4 font-medium">Title</th>
                <th className="py-2 pr-4 font-medium">Qty</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 pr-4 font-medium">Note</th>
                <th className="py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <tr key={task._id} className="border-b border-border align-top">
                  <td className="py-3 pr-4">
                    <Link
                      href={`/orders/${task.orderId}`}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {task.externalOrderId}
                    </Link>
                    <span className="mt-1 block text-xs text-muted">
                      Order {task.orderStatus}
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-medium">{task.sku}</td>
                  <td className="py-3 pr-4">{task.title}</td>
                  <td className="py-3 pr-4">{task.quantity}</td>
                  <td className="py-3 pr-4">{task.status}</td>
                  <td className="py-3 pr-4">
                    <NoteForm
                      key={`${task._id}:${task.note ?? ""}`}
                      note={task.note}
                      sku={task.sku}
                      disabled={busyId === task._id}
                      onSave={(note) =>
                        run(task._id, async () => {
                          await saveNote({ taskId: task._id, note });
                          setStatus("Note saved.");
                        })
                      }
                    />
                  </td>
                  <td className="py-3">
                    {task.status === "open" ? (
                      <button
                        type="button"
                        disabled={busyId === task._id}
                        className="rounded-md bg-primary px-3 py-1.5 text-bg hover:bg-primary-hover disabled:opacity-60"
                        onClick={() =>
                          run(task._id, async () => {
                            await markOrdered({ taskId: task._id });
                            setStatus("Marked ordered.");
                          })
                        }
                      >
                        Mark ordered
                      </button>
                    ) : null}
                    {task.status === "ordered" ? (
                      <button
                        type="button"
                        disabled={busyId === task._id}
                        className="rounded-md bg-primary px-3 py-1.5 text-bg hover:bg-primary-hover disabled:opacity-60"
                        onClick={() =>
                          run(task._id, async () => {
                            await markReceived({ taskId: task._id });
                            setStatus("Marked received.");
                          })
                        }
                      >
                        Mark received
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function NoteForm({
  note,
  sku,
  disabled,
  onSave,
}: {
  note?: string;
  sku: string;
  disabled: boolean;
  onSave: (note: string) => void;
}) {
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSave(String(data.get("note") ?? ""));
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap gap-2">
      <input
        name="note"
        defaultValue={note ?? ""}
        aria-label={`Note for ${sku}`}
        className="h-10 min-w-40 flex-1 rounded-md border border-border bg-bg px-3 font-display text-sm"
      />
      <button
        type="submit"
        disabled={disabled}
        className="h-10 rounded-md border border-border px-3 font-display text-sm disabled:opacity-60"
      >
        Save note
      </button>
    </form>
  );
}
