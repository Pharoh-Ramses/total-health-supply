"use client";

import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import type { api } from "@ths/backend/api";
import { CardNotice } from "@/components/panels";
import { signed } from "@/components/stock";
import {
  Field,
  inputClass,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

type Stock = NonNullable<FunctionReturnType<typeof api.inventory.stockForSku>>;

export function CountForm({ stock }: { stock: Stock }) {
  const command = useCommand();
  const [basis, setBasis] = useState<Stock["lastPhysicalMovementId"]>();
  const [counted, setCounted] = useState("");
  const [reason, setReason] = useState("");
  const changed = basis !== undefined && basis !== stock.lastPhysicalMovementId;
  const total = counted === "" ? null : Number(counted);
  const valid =
    total !== null &&
    /^\d+$/.test(counted) &&
    Number.isSafeInteger(total) &&
    total >= stock.reserved;

  function reset() {
    setCounted("");
    setReason("");
    setBasis(undefined);
  }

  return (
    <form
      className="space-y-4 font-display text-sm"
      onFocus={() => {
        if (basis === undefined) {
          setBasis(stock.lastPhysicalMovementId);
          command.setNotice(null);
        }
      }}
      onSubmit={async (event) => {
        event.preventDefault();
        if (command.busy || changed || !valid || basis === undefined) return;
        const outcome = await command.run(
          "stock.setCount",
          {
            skuId: stock.skuId,
            expectedMovementId: basis,
            onHand: total,
            reason,
          },
          ({ after }) =>
            `Count recorded. On hand is now ${after.onHand.toLocaleString()}.`,
        );
        if (outcome.ok) reset();
      }}
    >
      <p className="text-ink-secondary">
        Enter the full physical count, including reserved units. Use Receiving
        for deliveries.
      </p>
      <Field
        label="Counted on hand"
        hint={`Now ${stock.onHand.toLocaleString()} on hand, ${stock.reserved.toLocaleString()} reserved.`}
      >
        <input
          className={`${inputClass} tabular-nums`}
          name="count"
          type="number"
          inputMode="numeric"
          min={stock.reserved}
          step="1"
          required
          value={counted}
          disabled={command.busy || changed}
          onChange={(event) => setCounted(event.target.value)}
        />
      </Field>
      <Field label="Reason">
        <input
          className={inputClass}
          name="reason"
          placeholder="Cycle count, damaged case"
          required
          maxLength={500}
          value={reason}
          disabled={command.busy || changed}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      {changed && !command.busy ? (
        <>
          <p role="alert" className="text-danger">
            Stock changed during this count. Check stock history, then recount.
          </p>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => {
              reset();
              command.setNotice(null);
            }}
          >
            Start over
          </button>
        </>
      ) : (
        <>
          {total !== null ? (
            <p
              role="status"
              className={
                valid ? "tabular-nums text-ink-secondary" : "text-danger"
              }
            >
              {valid
                ? `Change ${signed(total - stock.onHand)} units. Free after count: ${(total - stock.reserved).toLocaleString()}.`
                : total < stock.reserved
                  ? "The count is below reserved stock. Recount and report the shortage."
                  : "Enter a whole number within range."}
            </p>
          ) : null}
          <button
            className={`${primaryButton} w-full justify-center`}
            disabled={command.busy || !valid || !reason.trim()}
          >
            {command.busy ? "Recording…" : "Record count"}
          </button>
          <CardNotice notice={command.notice} />
        </>
      )}
    </form>
  );
}
