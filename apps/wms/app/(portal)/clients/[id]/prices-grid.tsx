"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import type { Id } from "@ths/backend/dataModel";
import { usePagedRows } from "@/components/paging";
import { CardNotice } from "@/components/panels";
import { SkuPicker, type SkuRow } from "@/components/sku-picker";
import {
  Badge,
  inputClass,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import {
  cellAt,
  cellView,
  emptyGrid,
  priceGrid,
  type CellView,
  type Draft,
  type Field,
  type Saved,
} from "@/lib/price-grid";
import {
  PAGE,
  PRICE_REQUEST_EDIT,
  ProductCell,
  TabPager,
  Table,
  cell,
  day,
  quiet,
  type Detail,
  type TabProps,
} from "./table";

type Price = Detail["prices"][number];

const right = `${cell} text-right tabular-nums`;

const COLUMNS: Array<[label: string, className?: string]> = [
  ["Product"],
  ["Price", "text-right"],
  ["Retail", "hidden text-right sm:table-cell"],
  ["Below retail", "hidden text-right md:table-cell"],
  ["Cost", "text-right"],
  ["Profit", "text-right"],
  ["Source", "hidden md:table-cell"],
];

/** The open price request's products that have no price row yet. */
function requestDrafts(data: Detail): Draft[] {
  const open = data.priceRequests.find(
    (request) => request.status.kind === "open",
  );
  const held = new Set<string>(data.prices.map((price) => price.skuId));
  return (open?.products ?? [])
    .filter((product) => !held.has(product.skuId))
    .map((product) => ({
      key: product.skuId,
      sku: product.sku,
      title: product.title,
    }));
}

export function PricesTab({ data, top }: TabProps) {
  const fromRequest = useSearchParams().get("edit") === PRICE_REQUEST_EDIT;
  const [editing, setEditing] = useState(fromRequest);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3">
        <p className="font-display text-xs text-muted">
          {editing
            ? "Enter saves and moves down. Tab moves right. Esc undoes the cell."
            : null}
        </p>
        <button
          type="button"
          onClick={() => setEditing(!editing)}
          className={editing ? primaryButton : secondaryButton}
        >
          {editing ? "Done" : "Edit prices"}
        </button>
      </div>
      {editing ? (
        <PriceEditor
          data={data}
          drafts={fromRequest ? requestDrafts(data) : []}
        />
      ) : (
        <PriceList data={data} top={top} />
      )}
    </>
  );
}

function PriceList({ data, top }: TabProps) {
  const list = usePagedRows(data.prices, { size: PAGE });
  if (data.prices.length === 0)
    return (
      <p className={quiet}>
        This client has paid retail for everything it bought.
      </p>
    );
  return (
    <>
      <Table caption="Negotiated prices" head={COLUMNS}>
        {list.rows?.map((price) => (
          <tr key={price._id} className="border-b border-border">
            <ProductCell
              skuId={price.skuId}
              sku={price.sku}
              title={price.title}
            />
            <td className={right}>
              <PriceText price={price} />
            </td>
            <RetailCells price={price} />
            <td className={`${right} text-ink-secondary`}>
              {money(price.cost)}
            </td>
            <ProfitCell price={price} />
            <SourceCell price={price} />
          </tr>
        ))}
      </Table>
      <TabPager list={list} noun={["price", "prices"]} top={top} />
    </>
  );
}

const EDIT_COLUMNS: Array<[label: ReactNode, className?: string]> = [
  ["Product"],
  ["Price", "text-right"],
  ["Retail", "hidden text-right sm:table-cell"],
  [
    <>
      Cost
      <span className="block font-normal">for every client</span>
    </>,
    "text-right",
  ],
  ["Profit", "text-right"],
  ["Source"],
];

const actionButton =
  "h-8 whitespace-nowrap rounded-md px-2 font-display text-xs font-medium text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-60";

function savedOf(prices: Price[]): Saved {
  return Object.fromEntries(
    prices.map((price) => [
      price.skuId,
      {
        price: price.terms.kind === "staff" ? price.terms.unitPrice : null,
        cost: price.cost,
      },
    ]),
  );
}

function cellId(base: string, key: string, field: Field): string {
  return `${base}-${field}-${key}`;
}

function amountText(amount: number | null): string {
  return amount === null ? "" : amount.toFixed(2);
}

function PriceEditor({
  data,
  drafts: seed,
}: {
  data: Detail;
  drafts: Draft[];
}) {
  const base = useId();
  const [grid, dispatch] = useReducer(priceGrid, seed, (drafts) => ({
    ...emptyGrid,
    drafts,
  }));
  const save = useCommand();
  const act = useCommand();
  const [seen, setSeen] = useState(data.prices);
  if (seen !== data.prices) {
    setSeen(data.prices);
    dispatch({ type: "sync", saved: savedOf(data.prices) });
  }
  const picker = useRef<HTMLInputElement>(null);
  const saved = savedOf(data.prices);
  const drafts = grid.drafts.map((draft) => ({
    ...draft,
    key: draft.key as Id<"skus">,
  }));
  const keys = [
    ...data.prices.map((price) => price.skuId),
    ...drafts.map((draft) => draft.key),
  ];
  const inputId = (key: string, field: Field) => cellId(base, key, field);

  useEffect(() => {
    if (grid.focus)
      document
        .getElementById(cellId(base, grid.focus.key, grid.focus.field))
        ?.focus();
  }, [base, grid.focus]);

  function commit(key: Id<"skus">, field: Field): boolean {
    const action = {
      type: "commit",
      key,
      field,
      saved: saved[key]?.[field] ?? null,
    } as const;
    const before = cellAt(grid, key, field);
    const after = cellAt(priceGrid(grid, action), key, field);
    // Enter commits and then moves focus, so the blur that follows must see this commit or it sends twice.
    flushSync(() => dispatch(action));
    if (after?.status === "saving" && before?.status !== "saving")
      void send(key, field, after.sent);
    return after?.status !== "error";
  }

  async function send(key: Id<"skus">, field: Field, sent: number | null) {
    let outcome;
    if (field === "cost")
      outcome = await save.run("product.setCost", { skuId: key, cost: sent });
    else if (sent !== null)
      outcome = await save.run("client.setPrice", {
        clientId: data._id,
        skuId: key,
        price: { kind: "staff", unitPrice: sent },
      });
    if (outcome && !outcome.ok)
      dispatch({ type: "failed", key, field, message: outcome.message });
  }

  function setTerms(
    key: Id<"skus">,
    price: { kind: "retail" } | { kind: "order_history" },
  ) {
    void act.run("client.setPrice", { clientId: data._id, skuId: key, price });
  }

  function move(key: Id<"skus">, field: Field, step: 1 | -1) {
    for (
      let at = keys.indexOf(key) + step;
      at >= 0 && at < keys.length;
      at += step
    ) {
      const next = document.getElementById(inputId(keys[at], field));
      if (next) return next.focus();
    }
    if (step === 1) picker.current?.focus();
  }

  function onPick(row: SkuRow) {
    dispatch({
      type: "pick",
      row: { key: row.skuId, sku: row.sku, title: row.title },
      exists: saved[row.skuId] !== undefined,
    });
  }

  function onKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    key: Id<"skus">,
    field: Field,
  ) {
    if (event.key === "Escape") {
      event.preventDefault();
      flushSync(() => dispatch({ type: "revert", key, field }));
      if (!document.getElementById(inputId(key, field)))
        picker.current?.focus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (commit(key, field)) move(key, field, event.shiftKey ? -1 : 1);
    }
  }

  function amountInput(
    key: Id<"skus">,
    field: Field,
    label: string,
    server: number | null,
    { provisional = false, placeholder = "—" } = {},
  ) {
    const view = cellView(grid, key, field, amountText(server));
    return (
      <AmountInput
        id={inputId(key, field)}
        label={label}
        view={view}
        provisional={provisional && view.status === "idle"}
        placeholder={placeholder}
        onChange={(text) => dispatch({ type: "edit", key, field, text })}
        onBlur={() => commit(key, field)}
        onKeyDown={(event) => onKeyDown(event, key, field)}
      />
    );
  }

  return (
    <>
      <div className="px-5 empty:hidden">
        <CardNotice notice={act.notice} inline />
      </div>
      <Table caption="Negotiated prices" head={EDIT_COLUMNS}>
        {data.prices.map((price) => (
          <tr key={price._id} className="border-b border-border align-top">
            <ProductCell
              skuId={price.skuId}
              sku={price.sku}
              title={price.title}
            />
            <td className={right}>
              {amountInput(
                price.skuId,
                "price",
                `Price for ${price.title}`,
                price.unitPrice,
                {
                  provisional: price.terms.kind === "order_history",
                  placeholder: price.terms.kind === "retail" ? "Retail" : "—",
                },
              )}
              <InferredHint price={price} />
            </td>
            <td className={`${right} hidden text-ink-secondary sm:table-cell`}>
              {money(price.retailPrice)}
              {price.percentBelowRetail !== null ? (
                <span className="mt-0.5 block whitespace-nowrap text-xs text-muted">
                  {price.percentBelowRetail.toFixed(1)}% below
                </span>
              ) : null}
            </td>
            <td className={right}>
              {amountInput(
                price.skuId,
                "cost",
                `Cost of ${price.title}, for every client`,
                price.cost,
              )}
            </td>
            <ProfitCell price={price} />
            <td className="whitespace-nowrap py-2.5 tabular-nums text-ink-secondary">
              <SourceText price={price} />
              <span className="-ml-2 mt-1 flex gap-1">
                {price.terms.kind !== "retail" ? (
                  <button
                    type="button"
                    disabled={act.busy}
                    aria-label={`Charge retail for ${price.title}`}
                    onClick={() => setTerms(price.skuId, { kind: "retail" })}
                    className={actionButton}
                  >
                    Charge retail
                  </button>
                ) : null}
                {price.terms.kind !== "order_history" ? (
                  <button
                    type="button"
                    disabled={act.busy}
                    aria-label={`${price.inferred ? "Restore inferred price" : "Remove price"} for ${price.title}`}
                    onClick={() =>
                      setTerms(price.skuId, { kind: "order_history" })
                    }
                    className={actionButton}
                  >
                    {price.inferred ? "Restore inferred" : "Remove price"}
                  </button>
                ) : null}
              </span>
            </td>
          </tr>
        ))}
        {drafts.map((draft) => (
          <tr key={draft.key} className="border-b border-border align-top">
            <ProductCell
              skuId={draft.key}
              sku={draft.sku}
              title={draft.title}
            />
            <td className={right}>
              {amountInput(
                draft.key,
                "price",
                `Price for ${draft.title}`,
                null,
              )}
            </td>
            <td className={`${right} hidden text-muted sm:table-cell`}>—</td>
            <td className={`${right} text-muted`}>—</td>
            <td className={`${right} text-muted`}>—</td>
            <td className="py-2.5 text-muted">New price</td>
          </tr>
        ))}
      </Table>
      <div className="px-5 pb-5 pt-2">
        <SkuPicker ref={picker} onPick={onPick} />
      </div>
    </>
  );
}

const STATUS_TEXT = { saving: "Saving…", saved: "Saved" } as const;

function AmountInput({
  id,
  label,
  view,
  provisional,
  placeholder,
  onChange,
  onBlur,
  onKeyDown,
}: {
  id: string;
  label: string;
  view: CellView;
  provisional: boolean;
  placeholder: string;
  onChange: (text: string) => void;
  onBlur: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const note = `${id}-note`;
  return (
    <div className="ml-auto w-28">
      <span className="relative block">
        <span
          className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted"
          aria-hidden="true"
        >
          $
        </span>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={label}
          aria-invalid={view.status === "error"}
          aria-describedby={view.status === "idle" ? undefined : note}
          readOnly={view.status === "saving"}
          placeholder={placeholder}
          value={view.text}
          onChange={(event) => onChange(event.target.value)}
          onFocus={(event) => event.currentTarget.select()}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          className={[
            inputClass,
            "pl-6 text-right tabular-nums placeholder:text-muted",
            provisional ? "italic text-ink-secondary" : "text-ink",
            view.status === "error" ? "border-danger" : "",
          ].join(" ")}
        />
      </span>
      {view.status === "error" ? (
        <span
          id={note}
          role="alert"
          className="mt-1 block text-left text-xs font-medium text-danger"
        >
          {view.message}
        </span>
      ) : view.status === "saving" || view.status === "saved" ? (
        <span id={note} className="mt-1 block text-xs text-muted">
          {STATUS_TEXT[view.status]}
        </span>
      ) : null}
    </div>
  );
}

function PriceText({ price }: { price: Price }) {
  switch (price.terms.kind) {
    case "order_history":
      return (
        <span className="inline-flex items-center gap-2">
          <Badge tone="neutral">Inferred</Badge>
          <span className="italic text-ink-secondary">
            {money(price.unitPrice)}
          </span>
        </span>
      );
    case "staff":
      return (
        <>
          <span className="font-semibold text-ink">
            {money(price.unitPrice)}
          </span>
          <InferredHint price={price} />
        </>
      );
    case "retail":
      return (
        <span className="inline-flex items-center gap-2">
          <Badge tone="info">Retail</Badge>
          <span className="text-ink">{money(price.retailPrice)}</span>
        </span>
      );
  }
}

function InferredHint({ price }: { price: Price }) {
  if (
    price.terms.kind !== "staff" ||
    !price.inferred ||
    price.inferred.unitPrice === price.unitPrice
  )
    return null;
  return (
    <span className="mt-0.5 block text-xs font-normal text-muted">
      Inferred {money(price.inferred.unitPrice)}
    </span>
  );
}

function RetailCells({ price }: { price: Price }) {
  return (
    <>
      <td className={`${right} hidden text-ink-secondary sm:table-cell`}>
        {money(price.retailPrice)}
      </td>
      <td className={`${right} hidden text-ink-secondary md:table-cell`}>
        {price.percentBelowRetail === null
          ? "—"
          : `${price.percentBelowRetail.toFixed(1)}%`}
      </td>
    </>
  );
}

function ProfitCell({ price }: { price: Price }) {
  if (price.profit === null)
    return <td className={`${right} text-muted`}>—</td>;
  return (
    <td className={`${right} ${price.profit < 0 ? "text-danger" : "text-ink"}`}>
      {money(price.profit)}
      {price.marginPercent !== null ? (
        <span className="mt-0.5 block whitespace-nowrap text-xs text-muted">
          {price.marginPercent.toFixed(1)}% margin
        </span>
      ) : null}
    </td>
  );
}

function SourceCell({ price }: { price: Price }) {
  return (
    <td className="hidden whitespace-nowrap py-2.5 pr-4 tabular-nums text-ink-secondary md:table-cell">
      <SourceText price={price} />
    </td>
  );
}

function SourceText({ price }: { price: Price }) {
  const { terms } = price;
  return terms.kind === "order_history" ? (
    <>
      Inferred from{" "}
      <Link href={`/orders/woocommerce/${terms.orderId}`} className={linkClass}>
        {price.orderNumber ? `#${price.orderNumber}` : "an order"}
      </Link>{" "}
      <span className="text-muted">· {day(terms.orderedAt)}</span>
    </>
  ) : terms.kind === "staff" ? (
    <>
      Set by staff <span className="text-muted">· {day(terms.setAt)}</span>
    </>
  ) : (
    <>
      Retail <span className="text-muted">· set by staff</span>
    </>
  );
}
