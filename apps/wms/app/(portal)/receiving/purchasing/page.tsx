"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@ths/backend/api";
import { CardNotice } from "@/components/panels";
import { Segmented } from "@/components/list-controls";
import { Pager, usePagedQuery } from "@/components/paging";
import {
  Badge,
  PageHeader,
  inputClass,
  linkClass,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

type Task = FunctionReturnType<
  typeof api.procurement.tasksPage
>["page"][number];

const VIEWS = [
  {
    id: "open",
    label: "Open",
    empty:
      "Nothing to buy. A paid or Net 30 order that needs more than free stock shows up here.",
  },
  {
    id: "ordered",
    label: "Ordered",
    empty:
      "Nothing on order. Mark an open task ordered once the purchase is placed.",
  },
  {
    id: "received",
    label: "Received",
    empty: "No purchasing task has been covered by a delivery yet.",
  },
  {
    id: "cancelled",
    label: "Cancelled",
    empty: "No purchasing task has been cancelled.",
  },
] as const;

type View = (typeof VIEWS)[number]["id"];

function parseView(raw: string | null): View {
  return VIEWS.find((entry) => entry.id === raw)?.id ?? "open";
}

function since(at: number): string {
  return new Date(at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export default function PurchasingPage() {
  const params = useSearchParams();
  const view = parseView(params.get("status"));
  const tasks = usePagedQuery(
    api.procurement.tasksPage,
    { status: view },
    { size: 50 },
  );
  const top = useRef<HTMLDivElement>(null);
  const totals = useQuery(api.overview.totals, {});
  const counts =
    totals?.totals.kind === "counted" ? totals.totals.counts.task : null;
  const command = useCommand();
  const rows = tasks.rows;
  const current = VIEWS.find((entry) => entry.id === view) ?? VIEWS[0];

  function choose(next: View) {
    command.setNotice(null);
    window.history.replaceState(
      null,
      "",
      next === "open"
        ? "/receiving/purchasing"
        : `/receiving/purchasing?status=${next}`,
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchasing"
        actions={
          <Link className={primaryButton} href="/receiving">
            Receive a delivery
          </Link>
        }
      >
        Buy for paid and Net 30 orders. Record a delivery when goods arrive to
        update stock and waiting orders together.
      </PageHeader>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          label="Purchasing status"
          value={view}
          onChange={choose}
          options={VIEWS.map((entry) => ({
            id: entry.id,
            label: entry.label,
            count:
              counts && (entry.id === "open" || entry.id === "ordered")
                ? counts[entry.id]
                : null,
          }))}
        />
        <CardNotice notice={command.notice} inline />
      </div>

      {rows?.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm text-ink-secondary">
          {tasks.number === 1 ? current.empty : "No more purchasing tasks."}
        </p>
      ) : (
        <div
          ref={top}
          aria-busy={tasks.status === "loading"}
          className={`overflow-x-auto transition-opacity duration-150 ${tasks.status === "loading" && rows ? "opacity-60" : ""}`}
        >
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">
              {current.label} purchasing tasks
            </caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Product
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium sm:table-cell"
                >
                  Order
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium lg:table-cell"
                >
                  Since
                </th>
                <th scope="col" className="py-2.5 pr-4 text-right font-medium">
                  Still needed
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 text-right font-medium sm:table-cell"
                >
                  Received
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium md:table-cell"
                >
                  Note
                </th>
                {view === "open" || view === "ordered" ? (
                  <th scope="col" className="py-2.5 font-medium">
                    <span className="sr-only">Action</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {rows === undefined ? (
                <SkeletonRows />
              ) : (
                rows.map((task) => (
                  <TaskRow
                    key={task._id}
                    task={task}
                    view={view}
                    busy={command.busy}
                    onOrdered={() =>
                      command.run(
                        "purchasing.markOrdered",
                        { taskId: task._id },
                        () =>
                          "Marked ordered. Stock changes only when goods arrive.",
                      )
                    }
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      <Pager list={tasks} noun={["task", "tasks"]} top={top} />
    </div>
  );
}

function TaskRow({
  task,
  view,
  busy,
  onOrdered,
}: {
  task: Task;
  view: View;
  busy: boolean;
  onOrdered: () => void;
}) {
  return (
    <tr className="border-b border-border align-top hover:bg-surface">
      <td className="py-2.5 pr-4">
        <Link
          href={`/inventory/${task.skuId}`}
          className="line-clamp-2 font-medium text-ink hover:text-primary"
        >
          {task.title}
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="tabular-nums">{task.sku}</span>
          <Link
            href={`/orders/${task.orderId}`}
            className="tabular-nums underline-offset-2 hover:text-primary hover:underline sm:hidden"
          >
            Order {task.externalOrderId}
          </Link>
          {!task.releasedForFulfillment ? (
            <Badge tone="caution">Unpaid, do not purchase</Badge>
          ) : !task.paid && task.paymentTerms ? (
            <Badge tone="info">Net {task.paymentTerms.netDays}</Badge>
          ) : null}
        </div>
        {task.note ? (
          <p className="mt-1 text-xs text-ink-secondary md:hidden">
            {task.note}
          </p>
        ) : null}
      </td>
      <td className="hidden py-2.5 pr-4 tabular-nums sm:table-cell">
        <Link className={linkClass} href={`/orders/${task.orderId}`}>
          {task.externalOrderId}
        </Link>
      </td>
      <td className="hidden whitespace-nowrap py-2.5 pr-4 tabular-nums text-ink-secondary lg:table-cell">
        {since(task._creationTime)}
      </td>
      <td className="py-2.5 pr-4 text-right font-semibold tabular-nums text-ink">
        {task.remaining.toLocaleString()}
      </td>
      <td
        className={`hidden py-2.5 pr-4 text-right tabular-nums sm:table-cell ${task.receivedQty > 0 ? "text-ink-secondary" : "text-muted"}`}
      >
        {task.receivedQty.toLocaleString()}
        <span className="text-muted"> of {task.quantity.toLocaleString()}</span>
      </td>
      <td className="hidden min-w-56 py-1.5 pr-4 md:table-cell">
        <NoteField task={task} />
      </td>
      {view === "open" ? (
        <td className="py-1.5 text-right">
          <button
            type="button"
            className={`${secondaryButton} whitespace-nowrap`}
            disabled={busy || !task.releasedForFulfillment}
            onClick={onOrdered}
          >
            Mark ordered
          </button>
        </td>
      ) : view === "ordered" ? (
        <td className="whitespace-nowrap py-2.5 text-right">
          <Link className={linkClass} href="/receiving">
            Receive delivery
          </Link>
        </td>
      ) : null}
    </tr>
  );
}

function NoteField({ task }: { task: Task }) {
  const command = useCommand();
  const saved = task.note ?? "";
  const [note, setNote] = useState(saved);
  const dirty = note.trim() !== saved;
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        await command.run(
          "purchasing.saveNote",
          { taskId: task._id, note },
          () => "Note saved.",
        );
      }}
    >
      <input
        aria-label={`Note for ${task.sku} on order ${task.externalOrderId}`}
        className={`${inputClass} h-9`}
        value={note}
        onChange={(event) => {
          setNote(event.target.value);
          command.setNotice(null);
        }}
        placeholder="Supplier, PO number, ETA"
      />
      {dirty ? (
        <button
          className="h-9 shrink-0 rounded-md px-2.5 font-medium text-primary hover:bg-primary-subtle disabled:opacity-60"
          disabled={command.busy}
        >
          {command.busy ? "Saving…" : "Save"}
        </button>
      ) : null}
      {command.notice?.tone === "error" ? (
        <span role="alert" className="text-xs font-medium text-danger">
          {command.notice.text}
        </span>
      ) : command.notice && !dirty ? (
        <span role="status" className="shrink-0 text-xs text-success-ink">
          Saved
        </span>
      ) : null}
    </form>
  );
}

function SkeletonRows() {
  const bar = "h-3.5 animate-pulse rounded-sm";
  return Array.from({ length: 5 }, (_, index) => (
    <tr key={index} className="border-b border-border" aria-hidden="true">
      <td className="py-3 pr-4">
        <div className={`${bar} w-56 max-w-[50vw] bg-surface-raised`} />
        <div className={`${bar} mt-1.5 h-3 w-24 bg-surface`} />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className={`${bar} w-16 bg-surface`} />
      </td>
      <td className="hidden pr-4 lg:table-cell">
        <div className={`${bar} w-12 bg-surface`} />
      </td>
      <td className="pr-4">
        <div className={`${bar} ml-auto w-8 bg-surface-raised`} />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className={`${bar} ml-auto w-12 bg-surface`} />
      </td>
      <td className="hidden pr-4 md:table-cell">
        <div className={`${bar} h-9 w-full bg-surface`} />
      </td>
      <td />
    </tr>
  ));
}
