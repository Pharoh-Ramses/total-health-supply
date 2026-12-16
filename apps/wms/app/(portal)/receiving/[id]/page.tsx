"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import {
  BackLink,
  Card,
  CardNotice,
  PageSkeleton,
  Panel,
  Stat,
} from "@/components/panels";
import { signed } from "@/components/stock";
import {
  Empty,
  Field,
  inputClass,
  linkClass,
  money,
  primaryButton,
  when,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

type Detail = NonNullable<
  FunctionReturnType<typeof api.inventory.receiptDetail>
>;

const cell = "py-2.5 pr-4";
const head = "py-2 pr-4 font-medium";

export default function ReceiptDetail() {
  const { id } = useParams<{ id: Id<"receipts"> }>();
  const data = useQuery(api.inventory.receiptDetail, { receiptId: id });
  if (data === undefined) return <PageSkeleton label="Loading receipt" />;
  if (!data)
    return (
      <div className="space-y-3">
        <Empty>This receipt does not exist.</Empty>
        <Link href="/receiving" className={linkClass}>
          Back to receiving
        </Link>
      </div>
    );
  const { receipt } = data;
  const costed = data.lines.filter((line) => line.unitCost !== undefined);
  const cost = costed.reduce(
    (sum, line) => sum + line.quantity * (line.unitCost ?? 0),
    0,
  );
  return (
    <div className="space-y-6">
      <header>
        <BackLink href="/receiving">Receiving</BackLink>
        <h1 className="mt-2 max-w-[40ch] break-words font-display text-3xl font-semibold tracking-tight">
          {receipt.reference}
        </h1>
        <p className="mt-3 flex flex-wrap items-center gap-2 font-display text-sm text-ink-secondary">
          <span>{receipt.supplier ?? "No supplier given"}</span>
          <span className="text-border-strong" aria-hidden="true">
            ·
          </span>
          <span className="tabular-nums">{when(receipt.postedAt)}</span>
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <Panel
            title="Received lines"
            description="The receipt stays as it was recorded. A correction changes stock without editing these lines."
          >
            <div className="overflow-x-auto px-5 pb-5">
              <table className="w-full text-left font-display text-sm">
                <caption className="sr-only">Received lines</caption>
                <thead className="border-b border-border text-xs text-muted">
                  <tr>
                    <th scope="col" className={head}>
                      Product
                    </th>
                    <th scope="col" className={`${head} text-right`}>
                      Received
                    </th>
                    <th
                      scope="col"
                      className={`${head} hidden text-right sm:table-cell`}
                    >
                      Unit cost
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      Line cost
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.lines.map((line) => (
                    <tr
                      key={line._id}
                      className="relative border-b border-border hover:bg-surface"
                    >
                      <td className={cell}>
                        <Link
                          href={`/inventory/${line.skuId}`}
                          className="line-clamp-2 text-ink after:absolute after:inset-0 hover:text-primary"
                        >
                          {line.title}
                        </Link>
                        <span className="text-xs tabular-nums text-muted">
                          {line.sku}
                        </span>
                      </td>
                      <td
                        className={`${cell} text-right font-semibold tabular-nums text-ink`}
                      >
                        {line.quantity.toLocaleString()}
                      </td>
                      <td
                        className={`${cell} hidden text-right tabular-nums text-ink-secondary sm:table-cell`}
                      >
                        {line.unitCost === undefined ? (
                          <span className="text-muted">Unknown</span>
                        ) : (
                          money(line.unitCost)
                        )}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-ink-secondary">
                        {line.unitCost === undefined ? (
                          <span className="text-muted">—</span>
                        ) : (
                          money(line.quantity * line.unitCost)
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {data.corrections.length > 0 ? (
            <Panel
              title="Correction history"
              description="Check the reference before you retry a correction."
            >
              <ul className="divide-y divide-border px-5 pb-5 font-display text-sm">
                {data.corrections.map((change) => (
                  <li key={change._id} className="py-3">
                    <div className="flex flex-wrap justify-between gap-2 font-semibold">
                      <span className="break-all">
                        {change.reference ?? "Earlier correction"}
                      </span>
                      <span>
                        {
                          data.lines.find((line) => line.skuId === change.skuId)
                            ?.sku
                        }{" "}
                        · {signed(change.delta)} units
                      </span>
                    </div>
                    <p className="mt-1 break-words text-ink-secondary">
                      {change.note}
                    </p>
                    <p className="mt-1 text-xs text-muted">{when(change.at)}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          <Panel
            title="Reserved for orders"
            description="Units this delivery reserved for paid and Net 30 orders that were waiting on stock."
          >
            <div className="px-5 pb-5">
              {data.allocations.length === 0 ? (
                <p className="rounded-md border border-dashed border-border px-4 py-6 text-center font-display text-sm text-ink-secondary">
                  No waiting paid or Net 30 order needed this delivery. Every
                  unit became free stock.
                </p>
              ) : (
                <table className="w-full text-left font-display text-sm">
                  <caption className="sr-only">Reserved for orders</caption>
                  <thead className="border-b border-border text-xs text-muted">
                    <tr>
                      <th scope="col" className={head}>
                        Order
                      </th>
                      <th scope="col" className={head}>
                        SKU
                      </th>
                      <th scope="col" className="py-2 text-right font-medium">
                        Units
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.allocations.map((allocation) => (
                      <tr
                        key={`${allocation.orderId}-${allocation.skuId}`}
                        className="border-b border-border"
                      >
                        <td className={cell}>
                          <Link
                            className={linkClass}
                            href={`/orders/${allocation.orderId}`}
                          >
                            {allocation.externalOrderId}
                          </Link>
                        </td>
                        <td
                          className={`${cell} tabular-nums text-ink-secondary`}
                        >
                          {allocation.sku}
                        </td>
                        <td className="py-2.5 text-right font-medium tabular-nums text-ink">
                          {allocation.quantity.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Panel>
        </div>

        <aside className="space-y-6" aria-label="Receipt summary">
          <Card
            title="Delivery"
            action={
              <Link
                href="/settings/quickbooks-posting"
                className={`${linkClass} font-display text-sm`}
              >
                QuickBooks status
              </Link>
            }
          >
            <dl className="grid grid-cols-3 gap-3 font-display text-sm">
              <Stat label="Units" value={receipt.units.toLocaleString()} />
              <Stat label="Lines" value={receipt.lineCount.toLocaleString()} />
              <Stat
                label="Cost"
                value={costed.length === 0 ? "—" : money(cost)}
              />
            </dl>
            {costed.length > 0 && costed.length < data.lines.length ? (
              <p className="mt-3 font-display text-xs text-muted">
                Lines without a unit cost are left out of the cost.
              </p>
            ) : null}
            {receipt.note ? (
              <p className="mt-4 rounded-md bg-surface px-3 py-2 font-display text-sm text-ink-secondary">
                {receipt.note}
              </p>
            ) : null}
          </Card>
          <CorrectionCard key={id} receiptId={id} data={data} />
        </aside>
      </div>
    </div>
  );
}

function newCorrectionId(reference: string): string {
  return `${reference}-fix-${Math.random().toString(36).slice(2, 6)}`;
}

function CorrectionCard({
  receiptId,
  data,
}: {
  receiptId: Id<"receipts">;
  data: Detail;
}) {
  const command = useCommand();
  const products = [
    ...new Map(data.lines.map((line) => [line.skuId, line])).values(),
  ];
  const [skuId, setSkuId] = useState<Id<"skus"> | undefined>(
    products[0]?.skuId,
  );
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [correctionId, setCorrectionId] = useState(() =>
    newCorrectionId(data.receipt.reference),
  );
  const amount = Number(delta);
  const valid =
    /^[+-]?\d+$/.test(delta.trim()) &&
    Number.isSafeInteger(amount) &&
    amount !== 0;
  const chosen = products.find((line) => line.skuId === skuId);

  return (
    <Card title="Correct a line">
      <p className="mb-4 font-display text-sm text-ink-secondary">
        For a miscount on this delivery. The receipt stays as recorded, and
        reserved stock is protected. Enter the difference in units.
      </p>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (command.busy || !skuId || !valid) return;
          const result = await command.run(
            "stock.correctReceipt",
            {
              correctionId: correctionId.trim(),
              receiptId,
              skuId,
              delta: amount,
              reason,
            },
            () =>
              `Correction ${correctionId.trim()} recorded. Check Correction history below the received lines.`,
          );
          if (result.ok) {
            setDelta("");
            setReason("");
            setCorrectionId(newCorrectionId(data.receipt.reference));
          }
        }}
      >
        <Field label="Product">
          <select
            className={inputClass}
            value={skuId ?? ""}
            disabled={command.busy}
            onChange={(event) => {
              command.setNotice(null);
              setDelta("");
              setReason("");
              setSkuId(
                products.find((line) => line.skuId === event.target.value)
                  ?.skuId,
              );
            }}
          >
            {products.map((line) => (
              <option key={line.skuId} value={line.skuId}>
                {line.sku} · {line.title}
              </option>
            ))}
          </select>
        </Field>
        {chosen ? (
          <p
            className="text-sm tabular-nums text-ink-secondary"
            aria-live="polite"
          >
            Net received for {chosen.sku} after corrections:{" "}
            {chosen.netReceived.toLocaleString()} units.
            {valid && chosen.netReceived + amount < 0
              ? " This would remove more than this receipt contains. Check correction history."
              : null}
          </p>
        ) : null}
        <Field
          label="Change to on hand"
          hint={
            delta.trim() === ""
              ? "Positive adds units, negative removes them."
              : !valid
                ? "Enter a whole number other than zero."
                : `${amount > 0 ? "Adds" : "Removes"} ${Math.abs(amount).toLocaleString()} ${Math.abs(amount) === 1 ? "unit" : "units"} ${amount > 0 ? "to" : "from"} ${chosen?.sku ?? "this product"}.`
          }
        >
          <input
            className={`${inputClass} tabular-nums aria-[invalid=true]:border-danger`}
            type="text"
            disabled={command.busy}
            value={delta}
            onChange={(event) => setDelta(event.target.value)}
            aria-invalid={delta.trim() !== "" && !valid}
            placeholder="-2 or 3"
            required
          />
        </Field>
        <Field label="Reason">
          <input
            className={inputClass}
            value={reason}
            disabled={command.busy}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Two cases were short on the pallet"
            maxLength={500}
            required
          />
        </Field>
        <Field
          label="Correction reference"
          hint="Keep it if a request is interrupted, so a retry cannot post twice."
        >
          <input
            className={`${inputClass} tabular-nums`}
            value={correctionId}
            disabled={command.busy}
            onChange={(event) => setCorrectionId(event.target.value)}
            maxLength={100}
            required
          />
        </Field>
        <button
          className={`${primaryButton} w-full justify-center`}
          disabled={
            command.busy || !valid || !reason.trim() || !correctionId.trim()
          }
        >
          {command.busy ? "Recording…" : "Record correction"}
        </button>
      </form>
      <CardNotice notice={command.notice} />
      {command.notice?.tone === "ok" && chosen ? (
        <Link
          href={`/inventory/${chosen.skuId}`}
          className={`${linkClass} mt-1 inline-block font-display text-sm`}
        >
          Open {chosen.sku} stock history
        </Link>
      ) : null}
    </Card>
  );
}
