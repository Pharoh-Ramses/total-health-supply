"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@ths/backend/api";

import { CardNotice, Panel } from "@/components/panels";
import { SkuPicker, type SkuRow } from "@/components/sku-picker";
import { signed } from "@/components/stock";
import {
  Field,
  ProductStatusBadge,
  inputClass,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

export function AddStock() {
  const [chosen, setChosen] = useState<SkuRow | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (chosen === null) picker.current?.focus();
  }, [chosen]);

  return (
    <Panel
      title="Add stock"
      description="Find the product, then record the delivery it came on or set what is on the shelf."
    >
      <div className="px-5 pb-5">
        {chosen === null ? (
          <SkuPicker ref={picker} onPick={setChosen} />
        ) : (
          <Chosen row={chosen} onChange={() => setChosen(null)} />
        )}
      </div>
    </Panel>
  );
}

function Chosen({ row, onChange }: { row: SkuRow; onChange: () => void }) {
  const live = useQuery(api.inventory.stockForSku, { skuId: row.skuId });
  const stock = live ?? row;
  const command = useCommand();
  const [counted, setCounted] = useState("");
  const [reason, setReason] = useState("");
  const target = counted.trim() === "" ? null : Number(counted);
  const change =
    target !== null && Number.isSafeInteger(target)
      ? target - stock.onHand
      : null;

  return (
    <div className="space-y-5 font-display text-sm">
      <div className="flex items-start justify-between gap-3 rounded-md bg-surface px-4 py-3">
        <div className="min-w-0">
          <p className="line-clamp-2 font-medium text-ink">{row.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="tabular-nums">SKU {row.sku}</span>
            <span className="tabular-nums">
              {stock.onHand.toLocaleString()} on hand
              {stock.reserved > 0
                ? ` · ${stock.reserved.toLocaleString()} reserved`
                : ""}
            </span>
            {row.status !== "active" ? (
              <ProductStatusBadge status={row.status} />
            ) : null}
          </p>
        </div>
        <button
          type="button"
          onClick={onChange}
          className="shrink-0 rounded-sm px-1 text-primary underline-offset-2 hover:underline"
        >
          Change product
        </button>
      </div>

      <div className="grid gap-5 md:grid-cols-2 md:gap-0 md:divide-x md:divide-border">
        <section className="space-y-3 md:pr-6">
          <h3 className="font-semibold text-ink">It came on a delivery</h3>
          <p className="text-ink-secondary">
            Record it with the supplier&rsquo;s reference. Orders waiting for
            this product are reserved first.
          </p>
          <Link
            className={primaryButton}
            href={`/receiving?sku=${encodeURIComponent(row.sku)}`}
          >
            Record a delivery
          </Link>
        </section>

        <form
          className="space-y-3 border-t border-border pt-5 md:border-t-0 md:pl-6 md:pt-0"
          onSubmit={async (event) => {
            event.preventDefault();
            const outcome = await command.run(
              "stock.setCount",
              { skuId: row.skuId, onHand: Number(counted), reason },
              (result) =>
                `Count recorded. On hand is now ${result.after.onHand.toLocaleString()}.`,
            );
            if (outcome.ok) {
              setCounted("");
              setReason("");
            }
          }}
        >
          <h3 className="font-semibold text-ink">Set the shelf count</h3>
          <p className="text-ink-secondary">
            A manual change to on hand, for stock found on the shelf or an
            opening count.
          </p>
          <div className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
            <Field label="Counted on hand">
              <input
                className={`${inputClass} tabular-nums`}
                type="number"
                inputMode="numeric"
                min={stock.reserved}
                step="1"
                required
                value={counted}
                onChange={(event) => setCounted(event.target.value)}
              />
            </Field>
            <Field label="Reason">
              <input
                className={inputClass}
                required
                placeholder="Opening count, found on shelf"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </div>
          <p className="tabular-nums text-muted" aria-live="polite">
            {change === null || change === 0
              ? `Now ${stock.onHand.toLocaleString()} on hand.`
              : `On hand goes from ${stock.onHand.toLocaleString()} to ${(stock.onHand + change).toLocaleString()} (${signed(change)}).`}
          </p>
          <button className={secondaryButton} disabled={command.busy}>
            {command.busy ? "Recording…" : "Record count"}
          </button>
          <CardNotice notice={command.notice} inline />
        </form>
      </div>
    </div>
  );
}
