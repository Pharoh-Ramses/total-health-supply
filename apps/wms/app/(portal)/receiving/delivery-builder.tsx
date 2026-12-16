"use client";

import type { WmsCommands } from "@ths/backend/commands";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { Affixed, Card, Panel, Stat } from "@/components/panels";
import { SkuPicker, useExactSku, type SkuRow } from "@/components/sku-picker";
import {
  Field,
  ProductStatusBadge,
  inputClass,
  money,
  primaryButton,
  secondaryButton,
  textareaClass,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

import {
  LINE_LIMIT,
  isError,
  issueText,
  readPaste,
  review,
  type DraftLine,
  type Match,
  type ReceiptLine,
  type Review,
  type ReviewedLine,
} from "./delivery-draft";

type Received = Exclude<
  FunctionReturnType<WmsCommands["stock.receive"]>,
  { kind: "conflict" }
>;

type Delivery = {
  reference: string;
  supplier: string;
  note: string;
  lines: ReceiptLine[];
  shown: ReviewedLine[];
  units: number;
  cost: number;
  uncosted: number;
};

type Phase =
  | { kind: "editing" }
  | { kind: "reviewing"; delivery: Delivery; conflict: string | null }
  | { kind: "received"; delivery: Delivery; result: Received };

let nextKey = 0;
function newKey(): string {
  nextKey += 1;
  return `line-${nextKey}`;
}

export function DeliveryBuilder() {
  const command = useCommand();
  const [phase, setPhase] = useState<Phase>({ kind: "editing" });
  const [reference, setReference] = useState("");
  const [supplier, setSupplier] = useState("");
  const [note, setNote] = useState("");
  const params = useSearchParams();
  const [lines, setLines] = useState<DraftLine[]>(() => {
    const sku = params.get("sku")?.trim();
    return sku ? [{ key: newKey(), sku, quantity: "", unitCost: "" }] : [];
  });
  const [lookup, setLookup] = useState<ReadonlyMap<string, Match | null>>(
    () => new Map(),
  );
  const [focus, setFocus] = useState<string | null>(null);
  const [prefilled] = useState(lines.length > 0);
  const [tried, setTried] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focus === null) return;
    document.getElementById(`${focus}-quantity`)?.focus();
  }, [focus]);

  const checked = review(lines, lookup);
  const unresolved = [...new Set(lines.map((line) => line.sku.trim()))].filter(
    (sku) => !lookup.has(sku),
  );

  function remember(sku: string, match: Match | null) {
    setLookup((current) => new Map(current).set(sku, match));
  }

  function add(row: SkuRow) {
    remember(row.sku, row);
    const existing = lines.find((line) => line.sku.trim() === row.sku);
    if (existing) {
      document.getElementById(`${existing.key}-quantity`)?.focus();
      return;
    }
    const key = newKey();
    setLines([...lines, { key, sku: row.sku, quantity: "", unitCost: "" }]);
    setFocus(key);
  }

  function change(key: string, patch: Partial<DraftLine>) {
    setLines(
      lines.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function reset() {
    setReference("");
    setSupplier("");
    setNote("");
    setLines([]);
    setLookup(new Map());
    setTried(false);
    setPhase({ kind: "editing" });
    command.setNotice(null);
  }

  async function confirm(delivery: Delivery) {
    const outcome = await command.run("stock.receive", {
      reference: delivery.reference,
      supplier: delivery.supplier,
      note: delivery.note,
      lines: delivery.lines,
    });
    if (!outcome.ok) return;
    const result = outcome.result;
    if (result.kind === "conflict") {
      command.setNotice({
        tone: "error",
        text: "This reference has different saved contents. Open the existing receipt before changing anything.",
      });
      setPhase({ kind: "reviewing", delivery, conflict: result.receiptId });
      return;
    }
    setPhase({ kind: "received", delivery, result });
  }

  if (phase.kind === "received")
    return (
      <ReceivedPanel
        delivery={phase.delivery}
        result={phase.result}
        onAnother={reset}
      />
    );

  if (phase.kind === "reviewing")
    return (
      <ReviewPanel
        delivery={phase.delivery}
        conflict={phase.conflict}
        busy={command.busy}
        notice={command.notice}
        onBack={() => {
          command.setNotice(null);
          setPhase({ kind: "editing" });
        }}
        onConfirm={() => confirm(phase.delivery)}
      />
    );

  return (
    <form
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (checked.ready === null || reference.trim() === "") return;
        setPhase({
          kind: "reviewing",
          conflict: null,
          delivery: {
            reference: reference.trim(),
            supplier: supplier.trim(),
            note: note.trim(),
            lines: checked.ready,
            shown: checked.lines,
            units: checked.units,
            cost: checked.cost,
            uncosted: checked.uncosted,
          },
        });
      }}
    >
      {unresolved.map((sku) => (
        <SkuLookup key={sku} sku={sku} onResult={remember} />
      ))}
      <div className="min-w-0 space-y-6">
        <Panel
          title="Delivery"
          description="Use the supplier's delivery reference. It posts once, and reusing it with different contents is rejected."
        >
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
            <Field
              label="Delivery reference"
              hint={
                tried && reference.trim() === ""
                  ? "Enter the delivery reference."
                  : undefined
              }
            >
              <input
                className={inputClass}
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                maxLength={80}
                autoFocus={prefilled}
                aria-invalid={tried && reference.trim() === ""}
                aria-required="true"
              />
            </Field>
            <Field label="Supplier">
              <input
                className={inputClass}
                value={supplier}
                onChange={(event) => setSupplier(event.target.value)}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Note">
                <input
                  className={inputClass}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Packing slip number, damage, anything worth keeping"
                />
              </Field>
            </div>
          </div>
        </Panel>

        <Panel
          title="Received products"
          description="Find each product by name or SKU, then enter the quantity that arrived. Unit cost is optional."
        >
          <div className="space-y-4 px-5 pb-5">
            <LineEntry
              pickerRef={picker}
              onPick={add}
              onPaste={(pasted) => {
                setLines([
                  ...lines,
                  ...pasted.map((line) => ({ ...line, key: newKey() })),
                ]);
              }}
            />
            {lines.length === 0 ? (
              <p className="rounded-md border border-dashed border-border px-4 py-8 text-center font-display text-sm text-ink-secondary">
                No products on this delivery yet.
              </p>
            ) : (
              <LineList
                review={checked}
                showWaiting={tried}
                onChange={change}
                onRemove={(key) =>
                  setLines(lines.filter((line) => line.key !== key))
                }
                onDone={() => picker.current?.focus()}
              />
            )}
          </div>
        </Panel>
      </div>

      <aside
        className="space-y-6 lg:sticky lg:top-6"
        aria-label="Delivery total"
      >
        <TotalCard
          review={checked}
          lines={lines.length}
          missingReference={tried && reference.trim() === ""}
          showWaiting={tried}
        />
      </aside>
    </form>
  );
}

function SkuLookup({
  sku,
  onResult,
}: {
  sku: string;
  onResult: (sku: string, match: Match | null) => void;
}) {
  const row = useExactSku(sku);
  useEffect(() => {
    if (row !== undefined) onResult(sku, row);
  }, [row, sku, onResult]);
  return null;
}

function LineEntry({
  pickerRef,
  onPick,
  onPaste,
}: {
  pickerRef: RefObject<HTMLInputElement | null>;
  onPick: (row: SkuRow) => void;
  onPaste: (lines: Array<Omit<DraftLine, "key">>) => void;
}) {
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <SkuPicker ref={pickerRef} onPick={onPick} />
        <button
          type="button"
          className={`${secondaryButton} justify-center`}
          aria-expanded={pasting}
          onClick={() => setPasting(!pasting)}
        >
          Paste lines
        </button>
      </div>
      {pasting ? (
        <div className="space-y-2 rounded-md bg-surface p-4 font-display text-sm">
          <label htmlFor="paste-lines" className="block text-ink-secondary">
            One product per line: SKU, quantity, and an optional unit cost in
            USD. Commas or tabs, so rows copied from a spreadsheet work.
          </label>
          <textarea
            id="paste-lines"
            className={`${textareaClass} font-mono text-[13px]`}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setProblem(null);
            }}
            placeholder={"GLV-100, 24, 4.25\nMSK-200, 10"}
          />
          {problem ? (
            <p role="alert" className="font-medium text-danger">
              {problem}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              className="h-10 rounded-md px-3 font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink"
              onClick={() => {
                setPasting(false);
                setProblem(null);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => {
                const pasted = readPaste(text);
                if (pasted.kind === "error") {
                  setProblem(pasted.message);
                  return;
                }
                onPaste(pasted.lines);
                setText("");
                setPasting(false);
              }}
            >
              Add to delivery
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const LINE_GRID =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_6.5rem_7.5rem_6rem_2.5rem] sm:items-start";

function LineList({
  review: checked,
  showWaiting,
  onChange,
  onRemove,
  onDone,
}: {
  review: Review;
  showWaiting: boolean;
  onChange: (key: string, patch: Partial<DraftLine>) => void;
  onRemove: (key: string) => void;
  onDone: () => void;
}) {
  return (
    <div className="font-display text-sm">
      <div
        aria-hidden="true"
        className={`${LINE_GRID} hidden border-b border-border pb-2 text-xs text-muted sm:grid`}
      >
        <span>Product</span>
        <span>Quantity</span>
        <span>Unit cost</span>
        <span className="text-right">Line cost</span>
        <span />
      </div>
      <ol>
        {checked.lines.map((row, index) => (
          <LineRow
            key={row.line.key}
            row={row}
            number={index + 1}
            showWaiting={showWaiting}
            onChange={(patch) => onChange(row.line.key, patch)}
            onRemove={() => onRemove(row.line.key)}
            onDone={onDone}
          />
        ))}
      </ol>
    </div>
  );
}

function LineRow({
  row,
  number,
  showWaiting,
  onChange,
  onRemove,
  onDone,
}: {
  row: ReviewedLine;
  number: number;
  showWaiting: boolean;
  onChange: (patch: Partial<DraftLine>) => void;
  onRemove: () => void;
  onDone: () => void;
}) {
  const { line, match } = row;
  const shown = row.issues.filter(
    (issue) => isError(issue) || issue.kind === "checking" || showWaiting,
  );
  const quantityBad = row.issues.some(
    (issue) =>
      issue.kind === "bad_quantity" ||
      (issue.kind === "no_quantity" && showWaiting),
  );
  const costBad = row.issues.some((issue) => issue.kind === "bad_cost");
  const lineCost =
    row.quantity !== null && row.unitCost !== null
      ? row.quantity * row.unitCost
      : null;
  const label = `line ${number}, ${line.sku}`;
  const enter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      onDone();
    }
  };
  return (
    <li className={`${LINE_GRID} border-b border-border py-3`}>
      <div className="col-span-3 min-w-0 sm:col-span-1">
        <p className="line-clamp-2 font-medium text-ink">
          {match ? match.title : line.sku.trim()}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="tabular-nums">Line {number}</span>
          {match ? (
            <span className="tabular-nums">{line.sku.trim()}</span>
          ) : null}
          {match ? (
            <span className="tabular-nums">
              {match.onHand.toLocaleString()} on hand now
            </span>
          ) : null}
          {match && match.status !== "active" ? (
            <ProductStatusBadge status={match.status} />
          ) : null}
        </p>
        {shown.length > 0 ? (
          <ul className="mt-1 space-y-0.5 text-xs">
            {shown.map((issue) => (
              <li
                key={issue.kind}
                className={
                  isError(issue) ? "font-medium text-danger" : "text-muted"
                }
              >
                {issueText(issue, line.sku.trim())}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <Affixed suffix="units">
        <input
          id={`${line.key}-quantity`}
          className={`${inputClass} pr-12 tabular-nums aria-[invalid=true]:border-danger`}
          inputMode="numeric"
          aria-label={`Quantity received, ${label}`}
          aria-invalid={quantityBad}
          value={line.quantity}
          onChange={(event) => onChange({ quantity: event.target.value })}
          onKeyDown={enter}
        />
      </Affixed>
      <Affixed prefix="$">
        <input
          className={`${inputClass} pl-7 tabular-nums aria-[invalid=true]:border-danger`}
          inputMode="decimal"
          aria-label={`Unit cost in USD, ${label}`}
          aria-invalid={costBad}
          placeholder="Optional"
          value={line.unitCost}
          onChange={(event) => onChange({ unitCost: event.target.value })}
          onKeyDown={enter}
        />
      </Affixed>
      <p className="hidden h-10 items-center justify-end tabular-nums text-ink-secondary sm:flex">
        {lineCost === null ? (
          <span className="text-muted">—</span>
        ) : (
          money(lineCost)
        )}
      </p>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="grid size-10 place-items-center rounded-md text-muted hover:bg-surface hover:text-ink"
      >
        <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
          <path
            d="M4 4l8 8M12 4l-8 8"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </li>
  );
}

function TotalCard({
  review: checked,
  lines,
  missingReference,
  showWaiting,
}: {
  review: Review;
  lines: number;
  missingReference: boolean;
  showWaiting: boolean;
}) {
  const problems = [
    missingReference ? "Enter the delivery reference." : null,
    checked.tooMany
      ? `A delivery can have at most ${LINE_LIMIT} lines. Split it into two deliveries.`
      : null,
    checked.errors > 0
      ? `${checked.errors} ${checked.errors === 1 ? "line needs" : "lines need"} fixing.`
      : null,
    showWaiting && checked.pending > 0
      ? `${checked.pending} ${checked.pending === 1 ? "line is" : "lines are"} not complete yet.`
      : null,
    showWaiting && lines === 0 ? "Add at least one product." : null,
  ].filter((text) => text !== null);
  return (
    <Card title="Delivery total">
      <dl className="grid grid-cols-3 gap-3 font-display text-sm">
        <Stat label="Lines" value={lines.toLocaleString()} />
        <Stat label="Units" value={checked.units.toLocaleString()} />
        <Stat
          label="Cost"
          value={
            checked.cost > 0 || checked.uncosted === 0
              ? money(checked.cost)
              : "—"
          }
        />
      </dl>
      {checked.uncosted > 0 && lines > 0 ? (
        <p className="mt-3 font-display text-xs text-muted">
          {checked.uncosted}{" "}
          {checked.uncosted === 1 ? "line has" : "lines have"} no unit cost and{" "}
          {checked.uncosted === 1 ? "is" : "are"} left out of the cost.
        </p>
      ) : null}
      {problems.length > 0 ? (
        <ul
          aria-live="polite"
          className="mt-4 space-y-1 rounded-md bg-danger-subtle px-3 py-2 font-display text-sm text-danger"
        >
          {problems.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : null}
      <button
        type="submit"
        className={`${primaryButton} mt-4 w-full justify-center`}
      >
        Review delivery
      </button>
      <p className="mt-2 font-display text-xs text-muted">
        Nothing changes until you confirm on the next step.
      </p>
    </Card>
  );
}

function DeliveryFacts({ delivery }: { delivery: Delivery }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 px-5 pb-4 font-display text-sm sm:grid-cols-4">
      <Fact label="Reference" value={delivery.reference} />
      <Fact label="Supplier" value={delivery.supplier || "Not given"} />
      <Fact label="Units" value={delivery.units.toLocaleString()} />
      <Fact
        label="Cost"
        value={
          delivery.uncosted === delivery.lines.length
            ? "Unknown"
            : `${money(delivery.cost)}${delivery.uncosted > 0 ? " known" : ""}`
        }
      />
      {delivery.note ? (
        <div className="col-span-2 sm:col-span-4">
          <Fact label="Note" value={delivery.note} />
        </div>
      ) : null}
    </dl>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 break-words font-medium text-ink">{value}</dd>
    </div>
  );
}

function ReviewPanel({
  delivery,
  conflict,
  busy,
  notice,
  onBack,
  onConfirm,
}: {
  delivery: Delivery;
  conflict: string | null;
  busy: boolean;
  notice: ReturnType<typeof useCommand>["notice"];
  onBack: () => void;
  onConfirm: () => void;
}) {
  return (
    <Panel
      title="Check this delivery"
      description="Received units go to waiting paid and Net 30 orders first. The rest becomes free stock. Check QuickBooks posting for any blocked updates."
    >
      <DeliveryFacts delivery={delivery} />
      <div className="overflow-x-auto px-5 pb-5">
        <table className="w-full text-left font-display text-sm">
          <caption className="sr-only">Lines to receive</caption>
          <thead className="border-b border-border text-xs text-muted">
            <tr>
              <th scope="col" className="py-2 pr-4 font-medium">
                Product
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Adds
              </th>
              <th
                scope="col"
                className="hidden py-2 pr-4 text-right font-medium sm:table-cell"
              >
                Unit cost
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                On hand after
              </th>
            </tr>
          </thead>
          <tbody>
            {delivery.shown.map((row) => (
              <tr key={row.line.key} className="border-b border-border">
                <td className="py-2.5 pr-4">
                  <p className="line-clamp-2 text-ink">{row.match?.title}</p>
                  <p className="text-xs tabular-nums text-muted">
                    {row.line.sku.trim()}
                  </p>
                </td>
                <td className="pr-4 text-right font-semibold tabular-nums text-ink">
                  +{row.quantity?.toLocaleString()}
                </td>
                <td className="hidden pr-4 text-right tabular-nums text-ink-secondary sm:table-cell">
                  {row.unitCost === null ? (
                    <span className="text-muted">Unknown</span>
                  ) : (
                    money(row.unitCost)
                  )}
                </td>
                <td className="text-right tabular-nums text-ink-secondary">
                  {row.match && row.quantity !== null
                    ? (row.match.onHand + row.quantity).toLocaleString()
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {notice?.tone === "error" ? (
        <p
          role="alert"
          className="mx-5 mb-5 rounded-md bg-danger-subtle px-3 py-2 font-display text-sm font-medium text-danger"
        >
          {notice.text}{" "}
          {conflict ? (
            <Link
              href={`/receiving/${conflict}`}
              className="text-primary underline underline-offset-2"
            >
              Open it
            </Link>
          ) : null}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-3 rounded-b-lg border-t border-border bg-surface px-5 py-3 font-display text-sm">
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="h-10 rounded-md px-3 font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink disabled:opacity-60"
        >
          Back to edit
        </button>
        <button
          type="button"
          className={primaryButton}
          disabled={busy || conflict !== null}
          onClick={onConfirm}
        >
          {busy ? "Posting…" : "Confirm receipt"}
        </button>
      </div>
    </Panel>
  );
}

function ReceivedPanel({
  delivery,
  result,
  onAnother,
}: {
  delivery: Delivery;
  result: Received;
  onAnother: () => void;
}) {
  return (
    <Panel
      title={`${result.kind === "replayed" ? "Already recorded" : "Received"}: ${result.units} ${result.units === 1 ? "unit" : "units"}.`}
      description={
        result.kind === "replayed"
          ? `Delivery ${delivery.reference} was already posted with these contents. Nothing changed.`
          : `Delivery ${delivery.reference} is posted and on-hand stock is updated.`
      }
    >
      <div className="space-y-4 px-5 pb-5 font-display text-sm">
        {result.allocations.length > 0 ? (
          <div>
            <p className="font-medium text-ink">Reserved for waiting orders</p>
            <ul className="mt-1.5 space-y-1 text-ink-secondary">
              {result.allocations.map((allocation) => (
                <li
                  key={`${allocation.orderId}-${allocation.skuId}`}
                  className="tabular-nums"
                >
                  <Link
                    href={`/orders/${allocation.orderId}`}
                    className="text-primary underline-offset-2 hover:underline"
                  >
                    {allocation.externalOrderId}
                  </Link>{" "}
                  · {allocation.sku} · {allocation.quantity.toLocaleString()}{" "}
                  {allocation.quantity === 1 ? "unit" : "units"}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-ink-secondary">
            No waiting paid or Net 30 order needed these units. They are all free stock.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 rounded-b-lg border-t border-border bg-surface px-5 py-3">
        <Link
          href={`/receiving/${result.receiptId}`}
          className={secondaryButton}
        >
          Open receipt
        </Link>
        <button type="button" className={primaryButton} onClick={onAnother}>
          Record another delivery
        </button>
      </div>
    </Panel>
  );
}
