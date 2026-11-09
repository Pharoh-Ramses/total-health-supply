"use client";
import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@ths/backend/api";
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
  secondaryButton,
  when,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

type Line = { sku: string; quantity: number; unitCost?: number };
function readLines(text: string): Line[] {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length === 0 || lines.length > 200)
    throw new Error("Enter between 1 and 200 lines.");
  return lines.map((line, index) => {
    const [sku, raw, cost, extra] = line.split(",").map((s) => s.trim());
    const quantity = Number(raw);
    const unitCost = cost ? Number(cost) : undefined;
    if (
      !sku ||
      !raw ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      extra !== undefined ||
      (unitCost !== undefined && (!Number.isFinite(unitCost) || unitCost < 0))
    )
      throw new Error(
        `Line ${index + 1} needs SKU, a positive whole quantity, and an optional USD unit cost.`,
      );
    return { sku, quantity, ...(unitCost === undefined ? {} : { unitCost }) };
  });
}
export default function ReceivingPage() {
  const command = useCommand();
  const receipts = usePaginatedQuery(
    api.inventory.receiptsPage,
    {},
    { initialNumItems: 25 },
  );
  const [draft, setDraft] = useState<{
    reference: string;
    supplier: string;
    note: string;
    lines: Line[];
  } | null>(null);
  return (
    <div className="space-y-8">
      <PageHeader
        title="Receiving"
        actions={
          <Link className={secondaryButton} href="/receiving/purchasing">
            Purchasing and expected deliveries
          </Link>
        }
      >
        Record goods when they arrive. Each delivery reference posts once and
        has its own history.
      </PageHeader>
      <NoticeLine notice={command.notice} />
      <Section title="New delivery">
        <form
          className="space-y-4"
          onChange={() => setDraft(null)}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            try {
              setDraft({
                reference: String(f.get("reference")).trim(),
                supplier: String(f.get("supplier")).trim(),
                note: String(f.get("note")).trim(),
                lines: readLines(String(f.get("lines"))),
              });
              command.setNotice(null);
            } catch (error) {
              command.setNotice({
                tone: "error",
                text:
                  error instanceof Error ? error.message : "Check the lines.",
              });
            }
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Unique delivery reference"
              hint="Use the supplier's delivery reference. Reusing it with different contents is rejected."
            >
              <input
                name="reference"
                className={inputClass}
                required
                maxLength={80}
              />
            </Field>
            <Field label="Supplier">
              <input name="supplier" className={inputClass} />
            </Field>
          </div>
          <Field
            label="Received lines"
            hint="One line per product. SKU,quantity,optional unit cost in USD. No header row."
          >
            <textarea
              name="lines"
              className="min-h-32 w-full rounded-md border border-border bg-bg p-3 font-mono text-sm"
              placeholder="SKU-123,10,4.25"
              required
            />
          </Field>
          <Field label="Note">
            <input name="note" className={inputClass} />
          </Field>
          <button className={secondaryButton} disabled={command.busy}>
            Preview delivery
          </button>
        </form>
        {draft && (
          <div className="space-y-4 rounded-lg border border-border bg-surface p-5">
            <p className="font-semibold">
              {draft.reference} ·{" "}
              {draft.lines.reduce((sum, l) => sum + l.quantity, 0)} units will
              be added
            </p>
            <Table head={["SKU", "Quantity", "Unit cost USD"]}>
              {draft.lines.map((l, i) => (
                <tr key={i}>
                  <td className="py-2 pr-4">{l.sku}</td>
                  <td className="pr-4">+{l.quantity}</td>
                  <td>{l.unitCost ?? "Unknown"}</td>
                </tr>
              ))}
            </Table>
            <p className="text-sm">
              All products must exist. Stock will be allocated to waiting paid
              orders. QuickBooks changes remain visible if setup or delivery is
              blocked.
            </p>
            <button
              className={primaryButton}
              disabled={command.busy}
              onClick={async () => {
                const done = await command.run("stock.receive", draft, (r) =>
                  r.kind === "conflict"
                    ? "This reference has different saved contents. Open the existing receipt before changing anything."
                    : `${r.kind === "replayed" ? "Already recorded" : "Received"}: ${r.units} units.`,
                );
                if (done.ok && done.result.kind !== "conflict") setDraft(null);
              }}
            >
              Confirm receipt
            </button>
          </div>
        )}
      </Section>
      <Section title="Delivery history">
        {receipts.status === "LoadingFirstPage" ? (
          <Empty>Loading receipts…</Empty>
        ) : receipts.results.length === 0 ? (
          <Empty>No deliveries recorded yet.</Empty>
        ) : (
          <Table head={["Reference", "Supplier", "Units", "Received"]}>
            {receipts.results.map((r) => (
              <tr key={r._id} className="border-b border-border">
                <td className="py-3 pr-4">
                  <Link className={linkClass} href={`/receiving/${r._id}`}>
                    {r.reference}
                  </Link>
                </td>
                <td className="pr-4">{r.supplier ?? "—"}</td>
                <td className="pr-4">{r.units}</td>
                <td>{when(r.postedAt)}</td>
              </tr>
            ))}
          </Table>
        )}
        <LoadMore
          status={receipts.status}
          onMore={() => receipts.loadMore(25)}
        />
      </Section>
    </div>
  );
}
