"use client";
import { usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import {
  Empty,
  Field,
  LoadMore,
  NoticeLine,
  PageHeader,
  Section,
  Table,
  inputClass,
  linkClass,
  primaryButton,
  when,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
export default function StockDetail() {
  const { id } = useParams<{ id: Id<"skus"> }>();
  const stock = useQuery(api.inventory.stockForSku, { skuId: id });
  const movements = usePaginatedQuery(
    api.inventory.movementsPage,
    { skuId: id },
    { initialNumItems: 50 },
  );
  const command = useCommand();
  if (stock === undefined) return <Empty>Loading stock…</Empty>;
  if (!stock) return <Empty>Product not found.</Empty>;
  return (
    <div className="space-y-6">
      <PageHeader title={stock.title}>
        {stock.sku} · On hand {stock.onHand} · Reserved {stock.reserved} ·
        Available {stock.available}
      </PageHeader>
      <p>
        <Link className={linkClass} href={`/products/${id}`}>
          Edit product
        </Link>{" "}
        ·{" "}
        <Link className={linkClass} href="/receiving">
          Receive a delivery
        </Link>
      </p>
      <NoticeLine notice={command.notice} />
      <Section title="Correct a physical count">
        <p className="text-sm text-ink-secondary">
          Set the total counted units. This cannot reduce stock below the units
          reserved for orders.
        </p>
        <form
          className="flex flex-wrap gap-3 items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await command.run(
              "stock.setCount",
              {
                skuId: id,
                onHand: Number(f.get("count")),
                reason: String(f.get("reason")),
              },
              () =>
                "Count recorded. QuickBooks delivery follows the configured posting policy.",
            );
          }}
        >
          <Field label="Counted on hand">
            <input
              className={inputClass}
              name="count"
              type="number"
              min={stock.reserved}
              step="1"
              required
            />
          </Field>
          <Field label="Reason">
            <input className={inputClass} name="reason" required />
          </Field>
          <button className={primaryButton} disabled={command.busy}>
            Record count
          </button>
        </form>
      </Section>
      <Section title="Movement history">
        <Table
          head={["When", "Movement", "Quantity", "Stock change", "Reason"]}
        >
          {movements.results.map((m) => (
            <tr key={m._id} className="border-b border-border">
              <td className="py-2 pr-4">{when(m.at)}</td>
              <td className="pr-4">{m.type}</td>
              <td className="pr-4">{m.quantity}</td>
              <td className="pr-4">{m.delta ?? "Legacy"}</td>
              <td>
                {m.note}
                {m.receipt && (
                  <>
                    {" "}
                    ·{" "}
                    <Link
                      className={linkClass}
                      href={`/receiving/${m.receipt._id}`}
                    >
                      {m.receipt.reference}
                    </Link>
                  </>
                )}
              </td>
            </tr>
          ))}
        </Table>
        <LoadMore
          status={movements.status}
          onMore={() => movements.loadMore(50)}
        />
      </Section>
    </div>
  );
}
