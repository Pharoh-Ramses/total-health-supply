"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { api } from "@ths/backend/api";
import { runCommand } from "@/lib/actions";
import type { Id } from "@ths/backend/dataModel";

export default function OrderInvoicePage() {
  const params = useParams<{ id: string }>();
  const orderId = routeId(params.id);
  const invoice = useQuery(
    api.invoices.getByOrder,
    orderId ? { orderId } : "skip",
  );
  const detail = useQuery(
    api.fulfillment.orderDetail,
    orderId ? { orderId } : "skip",
  );
  const order = detail?.order;

  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onGenerate() {
    if (!orderId) return;
    setBusy(true);
    setStatus(null);
    try {
      const result = await runCommand("invoice.createDraft", { orderId });
      if (!result.ok) throw new Error(result.message);
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Could not generate the invoice.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onIssue() {
    if (!orderId) return;
    setBusy(true);
    setStatus(null);
    try {
      const result = await runCommand("invoice.issue", { orderId });
      if (!result.ok) throw new Error(result.message);
      setStatus("Invoice issued.");
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Could not issue the invoice.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!orderId) {
    return (
      <p className="font-display text-sm text-ink-secondary">
        Order not found.
      </p>
    );
  }
  if (invoice === undefined) {
    return <p className="font-display text-sm text-ink-secondary">Loading…</p>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/orders/${orderId}`}
          className="font-display text-sm text-primary"
        >
          Back to order
        </Link>
        <div className="flex flex-wrap gap-2">
          {invoice?.status === "draft" ? (
            <button
              type="button"
              disabled={busy}
              onClick={onIssue}
              className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover disabled:opacity-60"
            >
              Issue invoice
            </button>
          ) : null}
          {invoice ? (
            <button
              type="button"
              onClick={() => window.print()}
              className="h-10 rounded-md border border-border bg-bg px-4 font-display text-sm font-medium"
            >
              Print
            </button>
          ) : null}
        </div>
      </div>
      {status ? (
        <p
          role="status"
          className="font-display text-sm text-ink-secondary print:hidden"
        >
          {status}
        </p>
      ) : null}

      {invoice === null ? (
        <div className="rounded-lg border border-border bg-surface p-5">
          <h1 className="font-display text-3xl font-semibold">Invoice</h1>
          <p className="mt-2 text-ink-secondary">
            No invoice for this order yet.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={onGenerate}
            className="mt-4 h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover disabled:opacity-60"
          >
            Generate invoice
          </button>
        </div>
      ) : (
        <article className="rounded-lg border border-border bg-bg p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-semibold">
                {invoice.invoiceNumber ?? "Draft"}
              </h1>
              <p className="mt-2 font-display text-sm text-ink-secondary">
                {invoice.status === "issued" ? "Issued" : "Draft"}
                {invoice.issuedAt
                  ? ` · ${formatIssuedAt(invoice.issuedAt)}`
                  : ""}
                {invoice.paymentTerms
                  ? ` · Net ${invoice.paymentTerms.netDays} · Due ${invoice.dueDay ?? invoice.paymentTerms.dueDay}`
                  : ""}
              </p>
            </div>
            {order ? (
              <p className="font-display text-sm text-ink-secondary">
                Order {order.externalOrderId}
              </p>
            ) : null}
          </div>

          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            <Address
              title="Bill to"
              lines={[
                invoice.billToName,
                invoice.billToAddress1,
                invoice.billToAddress2,
                [
                  invoice.billToCity,
                  invoice.billToState,
                  invoice.billToPostcode,
                ]
                  .filter(Boolean)
                  .join(", "),
                invoice.billToCountry,
              ]}
            />
            <Address
              title="Ship to"
              lines={[
                invoice.shipToName,
                invoice.shipToAddress1,
                invoice.shipToAddress2,
                [
                  invoice.shipToCity,
                  invoice.shipToState,
                  invoice.shipToPostcode,
                ]
                  .filter(Boolean)
                  .join(", "),
                invoice.shipToCountry,
              ]}
            />
          </div>

          <div className="mt-8 overflow-x-auto">
            <table className="w-full text-left font-display text-sm">
              <thead className="border-b border-border text-muted">
                <tr>
                  <th className="py-2 pr-4 font-medium">SKU</th>
                  <th className="py-2 pr-4 font-medium">Description</th>
                  <th className="py-2 pr-4 font-medium">Qty</th>
                  <th className="py-2 pr-4 font-medium">Unit price</th>
                  <th className="py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {invoice.lines.map((line, index) => (
                  <tr
                    key={`${line.sku}-${index}`}
                    className="border-b border-border"
                  >
                    <td className="py-3 pr-4 font-medium">{line.sku}</td>
                    <td className="py-3 pr-4">{line.title}</td>
                    <td className="py-3 pr-4">{line.quantity}</td>
                    <td className="py-3 pr-4">{money(line.unitPrice)}</td>
                    <td className="py-3 text-right">{money(line.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td
                    colSpan={4}
                    className="py-3 pr-4 text-right font-display font-semibold"
                  >
                    Total
                  </td>
                  <td className="py-3 text-right font-display font-semibold">
                    {money(invoice.total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </article>
      )}
    </div>
  );
}

function routeId(
  value: string | string[] | undefined,
): Id<"fulfillmentOrders"> | undefined {
  const id =
    typeof value === "string"
      ? value
      : Array.isArray(value)
        ? value[0]
        : undefined;
  if (!id) return undefined;
  return id as Id<"fulfillmentOrders">;
}

function money(amount: number) {
  return `$${amount.toFixed(2)}`;
}

function formatIssuedAt(issuedAt: number) {
  return `${new Date(issuedAt).toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

function Address({
  title,
  lines,
}: {
  title: string;
  lines: Array<string | undefined>;
}) {
  const visible = lines.filter((line): line is string => Boolean(line));
  return (
    <div>
      <h2 className="font-display text-xs font-medium text-muted">{title}</h2>
      <div className="mt-2 text-sm">
        {visible.map((line, index) => (
          <p key={`${title}-${index}`}>{line}</p>
        ))}
      </div>
    </div>
  );
}
