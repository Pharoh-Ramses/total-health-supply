"use client";

import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { SearchBox } from "@/components/list-controls";
import { Pager, usePagedQuery, useUrlDraft } from "@/components/paging";
import { Affixed, CardNotice, Panel, SaveBar } from "@/components/panels";
import {
  Badge,
  Field,
  inputClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import {
  DEFAULT_PRICING_SAMPLE,
  parseNonNegativeInput,
  previewPricingRule,
  type PricingRule,
} from "@/lib/storefront-format";
import type { StorefrontWorkspaceData } from "./types";

type PricingRow = FunctionReturnType<
  typeof api.storefronts.pricingPage
>["page"][number];

const PRICING_MODES: ReadonlyArray<{
  kind: PricingRule["kind"];
  title: string;
  description: string;
}> = [
  {
    kind: "manual",
    title: "Manual",
    description: "Set retail prices individually per SKU below.",
  },
  {
    kind: "match_ths_retail",
    title: "Match THS retail",
    description: "Mirror each SKU's active THS retail price.",
  },
  {
    kind: "cost_markup",
    title: "Cost + markup %",
    description: "Add a percentage markup over warehouse unit cost.",
  },
  {
    kind: "retail_discount",
    title: "THS retail − discount %",
    description: "Discount each SKU's active THS retail price.",
  },
];

function samePricingRule(a: PricingRule, b: PricingRule): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "cost_markup" && b.kind === "cost_markup") {
    return (
      a.markupPercent === b.markupPercent &&
      a.roundToCents === b.roundToCents &&
      a.minMarginPercent === b.minMarginPercent
    );
  }
  if (a.kind === "retail_discount" && b.kind === "retail_discount") {
    return (
      a.discountPercent === b.discountPercent &&
      a.roundToCents === b.roundToCents &&
      a.minMarginPercent === b.minMarginPercent
    );
  }
  return true;
}

export function PricingTab({ data }: { data: StorefrontWorkspaceData }) {
  return (
    <div className="space-y-6">
      <DefaultPricingRulePanel data={data} />
      <SkuPricingOverridesPanel data={data} />
    </div>
  );
}

function DefaultPricingRulePanel({ data }: { data: StorefrontWorkspaceData }) {
  const command = useCommand();
  const savedKey = JSON.stringify(data.client.pricingRule);
  return (
    <Panel
      title="Default pricing rule"
      description="Applies to every offered SKU that does not have a manual storefront retail price override."
    >
      <DefaultPricingRuleForm key={savedKey} data={data} command={command} />
    </Panel>
  );
}

function DefaultPricingRuleForm({
  data,
  command,
}: {
  data: StorefrontWorkspaceData;
  command: ReturnType<typeof useCommand>;
}) {
  const saved = data.client.pricingRule;
  const initialPercent =
    saved.kind === "cost_markup"
      ? String(saved.markupPercent)
      : saved.kind === "retail_discount"
        ? String(saved.discountPercent)
        : "35";
  const initialRoundingEnabled =
    (saved.kind === "cost_markup" || saved.kind === "retail_discount") &&
    saved.roundToCents !== undefined;
  const initialRoundCents =
    saved.kind === "cost_markup" || saved.kind === "retail_discount"
      ? String(saved.roundToCents ?? 99)
      : "99";
  const initialMinMargin =
    saved.kind === "cost_markup" || saved.kind === "retail_discount"
      ? saved.minMarginPercent !== undefined
        ? String(saved.minMarginPercent)
        : ""
      : "";

  const [kind, setKind] = useState<PricingRule["kind"]>(saved.kind);
  const [percentText, setPercentText] = useState(initialPercent);
  const [roundingEnabled, setRoundingEnabled] = useState(
    initialRoundingEnabled,
  );
  const [roundCentsText, setRoundCentsText] = useState(initialRoundCents);
  const [minMarginText, setMinMarginText] = useState(initialMinMargin);

  function selectKind(nextKind: PricingRule["kind"]) {
    setKind(nextKind);
    if (nextKind === "cost_markup") {
      setPercentText(
        saved.kind === "cost_markup" ? String(saved.markupPercent) : "35",
      );
    } else if (nextKind === "retail_discount") {
      setPercentText(
        saved.kind === "retail_discount"
          ? String(saved.discountPercent)
          : "10",
      );
    }
  }

  function buildDraftRule():
    | { ok: true; rule: PricingRule }
    | { ok: false; message: string } {
    if (kind === "manual") return { ok: true, rule: { kind: "manual" } };
    if (kind === "match_ths_retail") {
      return { ok: true, rule: { kind: "match_ths_retail" } };
    }

    const percent = parseNonNegativeInput(percentText);
    if (percent === null || percent === "invalid") {
      return {
        ok: false,
        message:
          kind === "cost_markup"
            ? "Markup percentage must be zero or greater."
            : "Discount percentage must be between 0 and 100%.",
      };
    }
    if (kind === "retail_discount" && percent > 100) {
      return {
        ok: false,
        message: "Discount percentage must be between 0 and 100%.",
      };
    }

    let roundToCents: number | undefined;
    if (roundingEnabled) {
      const parsedCents = parseNonNegativeInput(roundCentsText);
      if (
        parsedCents === null ||
        parsedCents === "invalid" ||
        !Number.isInteger(parsedCents) ||
        parsedCents > 99
      ) {
        return {
          ok: false,
          message: "Cents rounding must be a whole number from 0 to 99.",
        };
      }
      roundToCents = parsedCents;
    }

    let minMarginPercent: number | undefined;
    if (minMarginText.trim() !== "") {
      const parsedMargin = parseNonNegativeInput(minMarginText);
      if (
        parsedMargin === null ||
        parsedMargin === "invalid" ||
        parsedMargin >= 100
      ) {
        return {
          ok: false,
          message: "Minimum margin must be greater than 0 and less than 100%.",
        };
      }
      if (parsedMargin > 0) minMarginPercent = parsedMargin;
    }

    if (kind === "cost_markup") {
      return {
        ok: true,
        rule: {
          kind: "cost_markup",
          markupPercent: percent,
          ...(roundToCents !== undefined ? { roundToCents } : {}),
          ...(minMarginPercent !== undefined ? { minMarginPercent } : {}),
        },
      };
    }
    return {
      ok: true,
      rule: {
        kind: "retail_discount",
        discountPercent: percent,
        ...(roundToCents !== undefined ? { roundToCents } : {}),
        ...(minMarginPercent !== undefined ? { minMarginPercent } : {}),
      },
    };
  }

  const parsedDraft = buildDraftRule();
  const preview = parsedDraft.ok
    ? previewPricingRule(parsedDraft.rule, DEFAULT_PRICING_SAMPLE)
    : {
        kind: "invalid" as const,
        price: null,
        marginPercent: null,
        floorApplied: false as const,
        note: parsedDraft.message,
      };

  const dirty = parsedDraft.ok
    ? !samePricingRule(parsedDraft.rule, saved)
    : true;

  function onReset() {
    setKind(saved.kind);
    setPercentText(initialPercent);
    setRoundingEnabled(initialRoundingEnabled);
    setRoundCentsText(initialRoundCents);
    setMinMarginText(initialMinMargin);
    command.setNotice(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!parsedDraft.ok) {
      command.setNotice({ tone: "error", text: parsedDraft.message });
      return;
    }
    await command.run(
      "storefront.setPricingRule",
      {
        storefrontId: data.storefront._id,
        pricingRule: parsedDraft.rule,
      },
      () => "Pricing rule saved. Re-pricing storefront listings.",
    );
  }

  return (
    <form onSubmit={onSubmit} onReset={onReset}>
      <div className="space-y-5 px-5 pb-5">
        <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <legend className="sr-only">Default pricing rule</legend>
          {PRICING_MODES.map((mode) => {
            const selected = kind === mode.kind;
            return (
              <label
                key={mode.kind}
                className={[
                  "cursor-pointer rounded-md border p-3.5 font-display transition-colors",
                  selected
                    ? "border-primary bg-primary-subtle/50"
                    : "border-border bg-bg hover:bg-surface",
                ].join(" ")}
              >
                <span className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="pricingRuleKind"
                    value={mode.kind}
                    checked={selected}
                    onChange={() => selectKind(mode.kind)}
                    className="mt-0.5 size-4 accent-primary"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">
                      {mode.title}
                    </span>
                    <span className="mt-1 block text-xs text-ink-secondary">
                      {mode.description}
                    </span>
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>

        {kind === "cost_markup" || kind === "retail_discount" ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label={
                kind === "cost_markup" ? "Markup percentage" : "Discount percentage"
              }
            >
              <Affixed suffix="%">
                <input
                  type="number"
                  min={0}
                  max={kind === "retail_discount" ? 100 : undefined}
                  step="0.1"
                  required
                  value={percentText}
                  onChange={(event) => setPercentText(event.target.value)}
                  className={`${inputClass} pr-8 text-right tabular-nums`}
                />
              </Affixed>
            </Field>

            <div className="font-display text-sm">
              <label className="mb-1 flex items-center gap-2 text-ink-secondary">
                <input
                  type="checkbox"
                  checked={roundingEnabled}
                  onChange={(event) => setRoundingEnabled(event.target.checked)}
                  className="size-4 accent-primary"
                />
                Round up to cents (.99)
              </label>
              <Affixed prefix=".">
                <input
                  type="number"
                  min={0}
                  max={99}
                  step={1}
                  disabled={!roundingEnabled}
                  aria-label="Rounding cents ending"
                  value={roundCentsText}
                  onChange={(event) => setRoundCentsText(event.target.value)}
                  className={`${inputClass} pl-6 text-right tabular-nums disabled:bg-surface disabled:text-muted`}
                />
              </Affixed>
              <span className="mt-1 block text-xs text-muted">
                0–99 (e.g. 99 ends prices at .99).
              </span>
            </div>

            <Field
              label="Minimum margin floor (optional)"
              hint="Never price below this gross margin over cost."
            >
              <Affixed suffix="%">
                <input
                  type="number"
                  min={0}
                  max={99.9}
                  step="0.1"
                  placeholder="None"
                  value={minMarginText}
                  onChange={(event) => setMinMarginText(event.target.value)}
                  className={`${inputClass} pr-8 text-right tabular-nums`}
                />
              </Affixed>
            </Field>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 rounded-md border border-border bg-surface px-4 py-3 font-display text-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              Live formula preview
            </p>
            <p className="mt-0.5 text-ink-secondary">
              Sample item: {money(DEFAULT_PRICING_SAMPLE.cost)} cost ·{" "}
              {money(DEFAULT_PRICING_SAMPLE.thsRetailPrice)} THS retail
            </p>
          </div>
          <div className="sm:text-right">
            {preview.kind === "computed" ? (
              <>
                <p className="text-lg font-semibold tabular-nums text-ink">
                  {money(preview.price)}
                  {preview.marginPercent !== null ? (
                    <span className="ml-2 text-xs font-normal text-ink-secondary">
                      {preview.marginPercent.toFixed(1)}% margin
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-muted">{preview.note}</p>
              </>
            ) : preview.kind === "invalid" ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {preview.note}
              </p>
            ) : (
              <p className="text-xs text-ink-secondary">{preview.note}</p>
            )}
          </div>
        </div>
      </div>

      <SaveBar
        label="Save pricing rule"
        dirty={dirty}
        busy={command.busy}
        notice={command.notice}
        disabled={!parsedDraft.ok}
      />
    </form>
  );
}

function SkuPricingOverridesPanel({ data }: { data: StorefrontWorkspaceData }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const [draft, setDraft] = useUrlDraft("pq");
  const command = useCommand();
  const top = useRef<HTMLDivElement>(null);

  const [editingSkuId, setEditingSkuId] = useState<Id<"skus"> | null>(null);
  const [retailDraft, setRetailDraft] = useState("");
  const [wholesaleDraft, setWholesaleDraft] = useState("");
  const [rowError, setRowError] = useState<string | null>(null);

  const search = params.get("pq") ?? "";
  const onlyOverrides = params.get("overrides") === "1";

  const queryArgs = {
    storefrontId: data.storefront._id,
    search: search.trim() || undefined,
    onlyOverrides,
  };

  const list = usePagedQuery(api.storefronts.pricingPage, queryArgs, {
    size: 25,
    key: "pricingAfter",
    scope: JSON.stringify(queryArgs),
  });

  function updateFilters(
    change: Partial<{ search: string; onlyOverrides: boolean }>,
  ) {
    const nextSearch = change.search !== undefined ? change.search : draft;
    if (change.search !== undefined) setDraft(change.search);
    const nextOnly =
      change.onlyOverrides !== undefined ? change.onlyOverrides : onlyOverrides;

    const next = new URLSearchParams();
    next.set("tab", "pricing");
    if (nextSearch.trim() !== "") next.set("pq", nextSearch);
    if (nextOnly) next.set("overrides", "1");
    window.history.replaceState(null, "", `${pathname}?${next.toString()}`);
  }

  function startEdit(row: PricingRow) {
    setEditingSkuId(row.skuId);
    setRetailDraft(
      row.manualRetailPrice !== null ? row.manualRetailPrice.toFixed(2) : "",
    );
    setWholesaleDraft(
      row.wholesalePrice !== null ? row.wholesalePrice.toFixed(2) : "",
    );
    setRowError(null);
    command.setNotice(null);
  }

  function cancelEdit() {
    setEditingSkuId(null);
    setRowError(null);
  }

  async function saveRow(row: PricingRow) {
    setRowError(null);
    const parsedRetail = parseNonNegativeInput(retailDraft);
    if (parsedRetail === "invalid") {
      setRowError("Retail price must be zero or greater, or blank to clear.");
      return;
    }
    const parsedWholesale = parseNonNegativeInput(wholesaleDraft);
    if (parsedWholesale === "invalid") {
      setRowError("Wholesale price must be zero or greater, or blank to clear.");
      return;
    }

    const retailChanged = parsedRetail !== row.manualRetailPrice;
    const wholesaleChanged = parsedWholesale !== row.wholesalePrice;
    if (!retailChanged && !wholesaleChanged) {
      setEditingSkuId(null);
      return;
    }

    const outcome = await command.run(
      "storefront.setSkuPriceOverride",
      {
        storefrontId: data.storefront._id,
        skuId: row.skuId,
        ...(retailChanged ? { retailPrice: parsedRetail } : {}),
        ...(wholesaleChanged ? { wholesalePrice: parsedWholesale } : {}),
      },
      () => `Saved pricing for ${row.sku}.`,
    );
    if (outcome.ok) {
      setEditingSkuId(null);
    }
  }

  async function clearRowOverrides(row: PricingRow) {
    setRowError(null);
    const outcome = await command.run(
      "storefront.setSkuPriceOverride",
      {
        storefrontId: data.storefront._id,
        skuId: row.skuId,
        ...(row.manualRetailPrice !== null ? { retailPrice: null } : {}),
        ...(row.wholesalePrice !== null ? { wholesalePrice: null } : {}),
      },
      () => `Cleared price overrides for ${row.sku}.`,
    );
    if (outcome.ok) {
      setEditingSkuId(null);
    }
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>, row: PricingRow) {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
    } else if (event.key === "Enter") {
      event.preventDefault();
      void saveRow(row);
    }
  }

  const loading = list.status === "loading";
  const empty = list.rows !== undefined && list.rows.length === 0;
  const next = list.status === "ready" ? list.next : null;
  const hasFilters = search.trim() !== "" || onlyOverrides;

  return (
    <Panel
      title="Per-SKU pricing & overrides"
      description="Override storefront retail or wholesale billing prices on individual SKUs. Leave a field blank to clear its override."
    >
      <div ref={top} className="scroll-mt-6 space-y-3 px-5 pb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SearchBox
            filter={{ search: draft }}
            onChange={(change) => updateFilters({ search: change.search ?? "" })}
            label="Search products or SKUs"
          />
          <label className="inline-flex items-center gap-2 font-display text-sm text-ink">
            <input
              type="checkbox"
              checked={onlyOverrides}
              onChange={(event) =>
                updateFilters({ onlyOverrides: event.target.checked })
              }
              className="size-4 accent-primary"
            />
            Overrides only
          </label>
        </div>

        {rowError ? (
          <p role="alert" className="font-display text-sm font-medium text-danger">
            {rowError}
          </p>
        ) : (
          <CardNotice notice={command.notice} inline />
        )}
      </div>

      {!empty ? (
        <div
          aria-busy={loading}
          className={`overflow-x-auto px-5 pb-2 transition-opacity duration-150 ${loading && list.rows ? "opacity-60" : ""}`}
        >
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">Per-SKU storefront pricing</caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Product / SKU
                </th>
                <th
                  scope="col"
                  className="hidden py-2 pr-4 text-right font-medium md:table-cell"
                >
                  Cost
                </th>
                <th
                  scope="col"
                  className="hidden py-2 pr-4 text-right font-medium lg:table-cell"
                >
                  THS retail
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Storefront retail
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Wholesale
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Source
                </th>
                <th
                  scope="col"
                  className="hidden py-2 pr-4 text-right font-medium sm:table-cell"
                >
                  Margin
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {list.rows === undefined ? (
                <PricingSkeletonRows />
              ) : (
                list.rows.map((row) => {
                  const editing = editingSkuId === row.skuId;
                  const hasOverride =
                    row.manualRetailPrice !== null ||
                    row.wholesalePrice !== null;
                  return (
                    <tr
                      key={row.skuId}
                      className="border-b border-border align-middle hover:bg-surface/60"
                    >
                      <td className="py-2.5 pr-4">
                        <Link
                          href={`/products/${row.skuId}`}
                          className="line-clamp-2 font-medium text-ink hover:text-primary"
                        >
                          {row.title}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                          <span className="tabular-nums">{row.sku}</span>
                          {row.variantLabel && row.variantLabel !== row.sku ? (
                            <span>· {row.variantLabel}</span>
                          ) : null}
                          {!row.listed ? (
                            <Badge tone="caution">Unlisted</Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="hidden whitespace-nowrap py-2.5 pr-4 text-right tabular-nums text-ink-secondary md:table-cell">
                        {money(row.cost)}
                      </td>
                      <td className="hidden whitespace-nowrap py-2.5 pr-4 text-right tabular-nums text-ink-secondary lg:table-cell">
                        {money(row.thsRetailPrice)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {editing ? (
                          <div className="ml-auto w-28">
                            <Affixed prefix="$">
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label={`Storefront retail override for ${row.sku}`}
                                placeholder={
                                  row.retailPrice > 0
                                    ? row.retailPrice.toFixed(2)
                                    : "Auto"
                                }
                                value={retailDraft}
                                onChange={(event) =>
                                  setRetailDraft(event.target.value)
                                }
                                onKeyDown={(event) => onInputKeyDown(event, row)}
                                className={`${inputClass} h-9 pl-6 text-right tabular-nums`}
                                autoFocus
                              />
                            </Affixed>
                          </div>
                        ) : (
                          <span
                            className={
                              row.manualRetailPrice !== null
                                ? "font-semibold text-ink"
                                : "text-ink"
                            }
                          >
                            {row.retailPrice > 0 ? money(row.retailPrice) : "—"}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {editing ? (
                          <div className="ml-auto w-28">
                            <Affixed prefix="$">
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label={`Wholesale price override for ${row.sku}`}
                                placeholder="None"
                                value={wholesaleDraft}
                                onChange={(event) =>
                                  setWholesaleDraft(event.target.value)
                                }
                                onKeyDown={(event) => onInputKeyDown(event, row)}
                                className={`${inputClass} h-9 pl-6 text-right tabular-nums`}
                              />
                            </Affixed>
                          </div>
                        ) : (
                          <span className="text-ink-secondary">
                            {money(row.wholesalePrice)}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        <PriceSourceBadge source={row.priceSource} />
                      </td>
                      <td
                        className={`hidden whitespace-nowrap py-2.5 pr-4 text-right tabular-nums sm:table-cell ${
                          row.marginPercent !== null && row.marginPercent < 0
                            ? "font-medium text-danger"
                            : "text-ink-secondary"
                        }`}
                      >
                        {row.marginPercent !== null
                          ? `${row.marginPercent.toFixed(1)}%`
                          : "—"}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right">
                        {editing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={command.busy}
                              onClick={() => void saveRow(row)}
                              className={`${primaryButton} h-8 px-3 text-xs`}
                            >
                              {command.busy ? "Saving…" : "Save"}
                            </button>
                            {hasOverride ? (
                              <button
                                type="button"
                                disabled={command.busy}
                                onClick={() => void clearRowOverrides(row)}
                                className="inline-flex h-8 items-center rounded-md border border-border bg-bg px-2.5 font-display text-xs font-medium text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-50"
                              >
                                Clear
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={command.busy}
                              onClick={cancelEdit}
                              className="inline-flex h-8 items-center rounded-md px-2 font-display text-xs font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={command.busy}
                            onClick={() => startEdit(row)}
                            className="inline-flex h-8 items-center rounded-md border border-border bg-bg px-2.5 font-display text-xs font-medium text-ink hover:bg-surface disabled:opacity-50"
                          >
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : list.number === 1 && next === null ? (
        <div className="px-5 pb-5">
          <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm">
            <p className="text-ink">
              {onlyOverrides
                ? "No SKU price overrides set yet."
                : search.trim() !== ""
                  ? `No storefront listings match “${search.trim()}”.`
                  : "No storefront listings are offered yet."}
            </p>
            {hasFilters ? (
              <button
                type="button"
                onClick={() =>
                  updateFilters({ search: "", onlyOverrides: false })
                }
                className={`${secondaryButton} mt-3`}
              >
                Clear filters
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="px-5 pb-5">
          <p className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm text-ink-secondary">
            {next === null
              ? "No more SKUs."
              : "Nothing on this page matched the filters. Next keeps looking further into the catalog."}
          </p>
        </div>
      )}

      <div className="px-5 pb-4 pt-2 empty:hidden">
        <Pager list={list} noun={["SKU", "SKUs"]} top={top} />
      </div>
    </Panel>
  );
}

function PriceSourceBadge({ source }: { source: PricingRow["priceSource"] }) {
  if (source === "override") return <Badge tone="info">Override</Badge>;
  if (source === "rule") return <Badge tone="positive">Rule</Badge>;
  if (source === "fallback") return <Badge tone="neutral">Fallback</Badge>;
  return <span className="text-muted">—</span>;
}

function PricingSkeletonRows() {
  return Array.from({ length: 6 }, (_, index) => (
    <tr key={index} className="border-b border-border" aria-hidden="true">
      <td className="py-3 pr-4">
        <div className="animate-pulse space-y-1.5">
          <div className="h-3.5 w-52 rounded-sm bg-surface-raised" />
          <div className="h-3 w-24 rounded-sm bg-surface" />
        </div>
      </td>
      <td className="hidden pr-4 md:table-cell">
        <div className="ml-auto h-3.5 w-14 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden pr-4 lg:table-cell">
        <div className="ml-auto h-3.5 w-14 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="pr-4">
        <div className="ml-auto h-3.5 w-16 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="pr-4">
        <div className="ml-auto h-3.5 w-14 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="pr-4">
        <div className="h-5 w-16 animate-pulse rounded-sm bg-surface" />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="ml-auto h-3.5 w-12 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td>
        <div className="ml-auto h-7 w-14 animate-pulse rounded-sm bg-surface" />
      </td>
    </tr>
  ));
}
