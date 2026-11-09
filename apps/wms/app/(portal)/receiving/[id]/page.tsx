"use client";
import { useQuery } from "convex/react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import {
  Empty,
  Field,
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
export default function ReceiptDetail() {
  const { id } = useParams<{ id: Id<"receipts"> }>();
  const data = useQuery(api.inventory.receiptDetail, { receiptId: id });
  const command = useCommand();
  if (data === undefined) return <Empty>Loading receipt…</Empty>;
  if (!data) return <Empty>Receipt not found.</Empty>;
  return (
    <div className="space-y-6">
      <PageHeader title={data.receipt.reference}>
        {data.receipt.supplier} · {when(data.receipt.postedAt)} ·{" "}
        {data.receipt.units} originally received
      </PageHeader>
      <NoticeLine notice={command.notice} />
      <Table head={["Product", "Received", "Unit cost USD"]}>
        {data.lines.map((l) => (
          <tr key={l._id} className="border-b border-border">
            <td className="py-3 pr-4">
              <Link className={linkClass} href={`/inventory/${l.skuId}`}>
                {l.sku}
              </Link>{" "}
              · {l.title}
            </td>
            <td className="pr-4">{l.quantity}</td>
            <td>
              {l.unitCost === undefined ? "Unknown" : l.unitCost.toFixed(2)}
            </td>
          </tr>
        ))}
      </Table>
      <Section title="Allocated to orders">
        {data.allocations.length === 0 ? (
          <Empty>No waiting paid orders needed this receipt.</Empty>
        ) : (
          <ul>
            {data.allocations.map((a, i) => (
              <li key={i}>
                <Link className={linkClass} href={`/orders/${a.orderId}`}>
                  {a.externalOrderId}
                </Link>{" "}
                · {a.sku} · {a.quantity} units
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Correct this delivery">
        <p className="text-sm text-ink-secondary">
          The original receipt stays unchanged. A signed correction adds or
          removes stock and records the reason. Reserved stock is protected.
        </p>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            const skuId = data.lines.find((l) => l.sku === f.get("sku"))?.skuId;
            if (!skuId) return;
            const result = await command.run(
              "stock.correctReceipt",
              {
                correctionId: String(f.get("correctionId")),
                receiptId: id,
                skuId,
                delta: Number(f.get("delta")),
                reason: String(f.get("reason")),
              },
              () =>
                "Correction recorded. See the product's movement history for the stock change.",
            );
            if (result.ok) form.reset();
          }}
        >
          <Field
            label="Unique correction reference"
            hint="Reuse this reference after an interrupted request to avoid posting twice."
          >
            <input
              name="correctionId"
              className={inputClass}
              required
              maxLength={100}
            />
          </Field>
          <Field label="Product">
            <select name="sku" className={inputClass}>
              {[...new Set(data.lines.map((l) => l.sku))].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field label="Quantity change, positive or negative">
            <input
              name="delta"
              type="number"
              step="1"
              className={inputClass}
              required
            />
          </Field>
          <Field label="Reason">
            <input name="reason" className={inputClass} required />
          </Field>
          <button className={primaryButton} disabled={command.busy}>
            Record correction
          </button>
        </form>
      </Section>
      <p>
        <Link className={linkClass} href="/settings/quickbooks-posting">
          QuickBooks delivery status
        </Link>{" "}
        ·{" "}
        <Link className={linkClass} href="/receiving">
          All receipts
        </Link>
      </p>
    </div>
  );
}
