"use client";
import { usePaginatedQuery } from "convex/react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { api } from "@ths/backend/api";
import {
  Empty,
  LoadMore,
  NoticeLine,
  PageHeader,
  Table,
  Tabs,
  linkClass,
  secondaryButton,
  inputClass,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
export default function PurchasingPage() {
  const params = useSearchParams();
  const raw = params.get("status");
  const view =
    raw === "ordered" || raw === "received" || raw === "cancelled"
      ? raw
      : "open";
  const tasks = usePaginatedQuery(
    api.procurement.tasksPage,
    { status: view },
    { initialNumItems: 50 },
  );
  const command = useCommand();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchasing"
        actions={
          <Link className={secondaryButton} href="/receiving">
            Receive goods
          </Link>
        }
      >
        Buy for paid orders. Record a delivery when goods arrive to update stock
        and waiting orders together.
      </PageHeader>
      <NoticeLine notice={command.notice} />
      <Tabs
        label="Purchasing status"
        items={["open", "ordered", "received", "cancelled"].map((s) => ({
          label: s,
          href: `?status=${s}`,
          active: s === view,
        }))}
      />
      {tasks.status === "LoadingFirstPage" ? (
        <Empty>Loading purchasing…</Empty>
      ) : tasks.results.length === 0 ? (
        <Empty>No {view} purchasing tasks.</Empty>
      ) : (
        <Table head={["Order", "SKU", "Needed", "Received", "Note", "Action"]}>
          {tasks.results.map((t) => (
            <tr key={t._id} className="border-b border-border">
              <td className="py-3 pr-4">
                <Link className={linkClass} href={`/orders/${t.orderId}`}>
                  {t.externalOrderId}
                </Link>
                {!t.paid && (
                  <span className="block">Unpaid, do not purchase</span>
                )}
              </td>
              <td className="pr-4">{t.sku}</td>
              <td className="pr-4">{t.remaining}</td>
              <td className="pr-4">{t.receivedQty}</td>
              <td className="pr-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    await command.run(
                      "purchasing.saveNote",
                      { taskId: t._id, note: String(f.get("note")) },
                      () => "Note saved.",
                    );
                  }}
                >
                  <input
                    aria-label={`Note for ${t.sku}`}
                    className={inputClass}
                    name="note"
                    defaultValue={t.note ?? ""}
                  />
                  <button disabled={command.busy} className={linkClass}>
                    Save note
                  </button>
                </form>
              </td>
              <td>
                {view === "open" && (
                  <button
                    className={secondaryButton}
                    disabled={command.busy || !t.paid}
                    onClick={() =>
                      command.run(
                        "purchasing.markOrdered",
                        { taskId: t._id },
                        () =>
                          "Marked ordered. Stock changes only when goods arrive.",
                      )
                    }
                  >
                    Mark ordered
                  </button>
                )}
                {view === "ordered" && (
                  <Link className={linkClass} href="/receiving">
                    Receive delivery
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <LoadMore status={tasks.status} onMore={() => tasks.loadMore(50)} />
    </div>
  );
}
