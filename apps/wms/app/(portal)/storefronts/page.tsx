"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api } from "@ths/backend/api";
import { Affixed, Panel } from "@/components/panels";
import {
  Badge,
  Field,
  NoticeLine,
  PageHeader,
  inputClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import {
  formatCatalogRuleSummary,
  formatPricingRuleModifiers,
  formatPricingRuleSummary,
  isValidStorefrontSlug,
  parseNonNegativeInput,
  previewPricingRule,
  suggestStorefrontSlug,
  type CatalogRule,
  type PricingRule,
} from "@/lib/storefront-format";

type DirectoryRow = FunctionReturnType<typeof api.storefronts.directory>[number];
type CatalogKind = CatalogRule["kind"];
type PricingKind = PricingRule["kind"];

const CATALOG_OPTIONS: ReadonlyArray<{
  kind: CatalogKind;
  label: string;
  hint: string;
}> = [
  {
    kind: "all",
    label: "All eligible",
    hint: "Offer every active product that matches OTC and provider-only eligibility.",
  },
  {
    kind: "curated",
    label: "Curated",
    hint: "Start empty and include specific products or variants on the Catalog tab.",
  },
  {
    kind: "filtered",
    label: "Filtered",
    hint: "Filter by brands and categories on the Catalog tab right after creation.",
  },
];

const PRICING_OPTIONS: ReadonlyArray<{
  kind: PricingKind;
  label: string;
}> = [
  { kind: "match_ths_retail", label: "Match THS retail" },
  { kind: "cost_markup", label: "Cost + markup %" },
  { kind: "retail_discount", label: "THS retail − discount %" },
  { kind: "manual", label: "Manual" },
];

export default function StorefrontsPage() {
  const storefronts = useQuery(api.storefronts.directory, {});
  const [creating, setCreating] = useState(false);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Storefronts"
        actions={
          <button
            type="button"
            className={primaryButton}
            aria-expanded={creating}
            onClick={() => setCreating((open) => !open)}
          >
            {creating ? "Close form" : "Add storefront client"}
          </button>
        }
      >
        Configure client storefronts, catalog selection rules, and default
        pricing formulas.
      </PageHeader>

      {creating ? (
        <NewStorefrontPanel onClose={() => setCreating(false)} />
      ) : null}

      {storefronts === undefined || storefronts.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">Storefronts</caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Storefront
                </th>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Status
                </th>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Catalog mode
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium md:table-cell"
                >
                  Pricing rule
                </th>
                <th
                  scope="col"
                  className="whitespace-nowrap py-2.5 pr-4 text-right font-medium"
                >
                  Active products
                </th>
                <th
                  scope="col"
                  className="whitespace-nowrap py-2.5 text-right font-medium"
                >
                  Active SKUs
                </th>
              </tr>
            </thead>
            <tbody>
              {storefronts === undefined ? (
                <SkeletonRows />
              ) : (
                storefronts.map((row) => (
                  <StorefrontRow key={row._id} row={row} />
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm">
          <p className="text-ink">No storefronts yet.</p>
          <p className="mt-1 text-ink-secondary">
            Add a storefront client to configure its catalog rules, pricing
            formula, and listings.
          </p>
          {!creating ? (
            <button
              type="button"
              className={`${secondaryButton} mt-4`}
              onClick={() => setCreating(true)}
            >
              Add storefront client
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function StorefrontRow({ row }: { row: DirectoryRow }) {
  const modifiers = formatPricingRuleModifiers(row.pricingRule);
  const catalogTone =
    row.catalogRule.kind === "curated"
      ? "info"
      : row.catalogRule.kind === "filtered"
        ? "caution"
        : "neutral";

  return (
    <tr className="relative border-b border-border hover:bg-surface">
      <td className="py-3 pr-4">
        <Link
          href={`/storefronts/${row._id}`}
          className="block font-medium text-ink after:absolute after:inset-0 hover:text-primary"
        >
          {row.name}
        </Link>
        <span className="mt-0.5 block text-xs tabular-nums text-muted">
          {row.slug}
        </span>
      </td>
      <td className="py-3 pr-4">
        <span className="flex flex-wrap gap-1.5">
          <Badge tone={row.status === "active" ? "positive" : "caution"}>
            {row.status === "active" ? "Active" : "Paused"}
          </Badge>
          {row.convergenceState === "running" ? (
            <Badge tone="info">Syncing…</Badge>
          ) : null}
        </span>
      </td>
      <td className="py-3 pr-4">
        <Badge tone={catalogTone}>
          {formatCatalogRuleSummary(row.catalogRule)}
        </Badge>
      </td>
      <td className="hidden py-3 pr-4 md:table-cell">
        <span className="text-ink">
          {formatPricingRuleSummary(row.pricingRule)}
        </span>
        {modifiers.length > 0 ? (
          <span className="mt-0.5 block text-xs text-muted">
            {modifiers.join(" · ")}
          </span>
        ) : null}
      </td>
      <td className="whitespace-nowrap py-3 pr-4 text-right font-medium tabular-nums text-ink">
        {row.activeProductCount.toLocaleString()}
      </td>
      <td className="whitespace-nowrap py-3 text-right tabular-nums text-ink-secondary">
        {row.activeListingCount.toLocaleString()}
      </td>
    </tr>
  );
}

function NewStorefrontPanel({ onClose }: { onClose: () => void }) {
  const command = useCommand();
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [contactEmail, setContactEmail] = useState("");
  const [listsOtc, setListsOtc] = useState(true);
  const [listsProviderOnly, setListsProviderOnly] = useState(false);
  const [packingSlipName, setPackingSlipName] = useState("");
  const [hideSupplierIdentity, setHideSupplierIdentity] = useState(false);
  const [catalogKind, setCatalogKind] = useState<CatalogKind>("all");
  const [pricingKind, setPricingKind] =
    useState<PricingKind>("match_ths_retail");
  const [percentText, setPercentText] = useState("35");
  const [validationError, setValidationError] = useState<string | null>(null);

  function buildPricingRule(): PricingRule | null {
    if (pricingKind === "manual") return { kind: "manual" };
    if (pricingKind === "match_ths_retail") return { kind: "match_ths_retail" };
    const parsed = parseNonNegativeInput(percentText);
    if (parsed === null || parsed === "invalid") return null;
    if (pricingKind === "cost_markup") {
      return { kind: "cost_markup", markupPercent: parsed };
    }
    if (parsed > 100) return null;
    return { kind: "retail_discount", discountPercent: parsed };
  }

  const draftPricingRule = buildPricingRule();
  const preview = draftPricingRule
    ? previewPricingRule(draftPricingRule)
    : null;

  function onNameChange(nextName: string) {
    setName(nextName);
    if (!slugEdited) {
      setSlug(suggestStorefrontSlug(nextName));
    }
  }

  function onSlugChange(nextSlug: string) {
    const normalized = nextSlug.toLowerCase();
    setSlug(normalized);
    setSlugEdited(normalized.trim() !== "");
  }

  function onPricingKindChange(nextKind: PricingKind) {
    setPricingKind(nextKind);
    setValidationError(null);
    if (nextKind === "cost_markup") setPercentText("35");
    else if (nextKind === "retail_discount") setPercentText("10");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);
    const cleanName = name.trim();
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanName) {
      setValidationError("Storefront name is required.");
      return;
    }
    if (!isValidStorefrontSlug(cleanSlug)) {
      setValidationError(
        "Slug must use lowercase letters, digits, and hyphens (1 to 64 characters).",
      );
      return;
    }
    const pricingRule = buildPricingRule();
    if (!pricingRule) {
      setValidationError(
        pricingKind === "retail_discount"
          ? "Discount percentage must be between 0 and 100%."
          : "Markup percentage must be zero or greater.",
      );
      return;
    }

    const catalogRule: CatalogRule =
      catalogKind === "filtered"
        ? { kind: "filtered", brandSlugs: [], categorySlugs: [] }
        : { kind: catalogKind };

    const outcome = await command.run("storefront.create", {
      name: cleanName,
      slug: cleanSlug,
      ...(contactEmail.trim() ? { contactEmail: contactEmail.trim() } : {}),
      listsOtc,
      listsProviderOnly,
      ...(packingSlipName.trim()
        ? { packingSlipName: packingSlipName.trim() }
        : {}),
      hideSupplierIdentity,
      catalogRule,
      pricingRule,
    });
    if (outcome.ok) {
      router.push(`/storefronts/${outcome.result.storefrontId}`);
    }
  }

  const activeNotice = validationError
    ? ({ tone: "error", text: validationError } as const)
    : command.notice;

  return (
    <Panel
      title="New storefront client"
      description="Creates the linked client and storefront connection, then begins converging eligible listings."
    >
      <form onSubmit={onSubmit}>
        <div className="space-y-5 px-5 pb-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Storefront name">
              <input
                name="name"
                value={name}
                onChange={(event) => onNameChange(event.target.value)}
                required
                autoFocus
                placeholder="Vitality Wellness Clinic"
                className={inputClass}
              />
            </Field>
            <Field
              label="Slug"
              hint="Lowercase letters, digits, and hyphens. Used in API paths and storefront lookup."
            >
              <input
                name="slug"
                value={slug}
                onChange={(event) => onSlugChange(event.target.value)}
                required
                autoComplete="off"
                spellCheck={false}
                placeholder="vitality-wellness-clinic"
                className={`${inputClass} tabular-nums`}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contact email (optional)">
              <input
                name="contactEmail"
                type="email"
                value={contactEmail}
                onChange={(event) => setContactEmail(event.target.value)}
                autoComplete="off"
                placeholder="ops@clinic.com"
                className={inputClass}
              />
            </Field>
            <Field label="Packing slip name (optional)">
              <input
                name="packingSlipName"
                value={packingSlipName}
                onChange={(event) => setPackingSlipName(event.target.value)}
                placeholder="Shown on fulfillment packing slips"
                className={inputClass}
              />
            </Field>
          </div>

          <fieldset className="space-y-2.5 font-display text-sm">
            <legend className="text-ink-secondary">
              Product eligibility & fulfillment
            </legend>
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
              <label className="inline-flex items-center gap-2 text-ink">
                <input
                  type="checkbox"
                  checked={listsOtc}
                  onChange={(event) => setListsOtc(event.target.checked)}
                  className="size-4 accent-primary"
                />
                OTC products
              </label>
              <label className="inline-flex items-center gap-2 text-ink">
                <input
                  type="checkbox"
                  checked={listsProviderOnly}
                  onChange={(event) =>
                    setListsProviderOnly(event.target.checked)
                  }
                  className="size-4 accent-primary"
                />
                Provider-only products
              </label>
              <label className="inline-flex items-center gap-2 text-ink">
                <input
                  type="checkbox"
                  checked={hideSupplierIdentity}
                  onChange={(event) =>
                    setHideSupplierIdentity(event.target.checked)
                  }
                  className="size-4 accent-primary"
                />
                Hide supplier identity on packing slips
              </label>
            </div>
          </fieldset>

          <div className="grid gap-4 border-t border-border pt-4 lg:grid-cols-2">
            <Field
              label="Initial catalog mode"
              hint={
                CATALOG_OPTIONS.find((option) => option.kind === catalogKind)
                  ?.hint
              }
            >
              <select
                value={catalogKind}
                onChange={(event) =>
                  setCatalogKind(event.target.value as CatalogKind)
                }
                className={inputClass}
              >
                {CATALOG_OPTIONS.map((option) => (
                  <option key={option.kind} value={option.kind}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>

            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
                <Field label="Initial pricing rule">
                  <select
                    value={pricingKind}
                    onChange={(event) =>
                      onPricingKindChange(event.target.value as PricingKind)
                    }
                    className={inputClass}
                  >
                    {PRICING_OPTIONS.map((option) => (
                      <option key={option.kind} value={option.kind}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                {pricingKind === "cost_markup" ||
                pricingKind === "retail_discount" ? (
                  <Field
                    label={
                      pricingKind === "cost_markup" ? "Markup" : "Discount"
                    }
                  >
                    <Affixed suffix="%">
                      <input
                        type="number"
                        min={0}
                        max={pricingKind === "retail_discount" ? 100 : undefined}
                        step="0.1"
                        required
                        value={percentText}
                        onChange={(event) => setPercentText(event.target.value)}
                        className={`${inputClass} pr-8 text-right tabular-nums`}
                      />
                    </Affixed>
                  </Field>
                ) : null}
              </div>

              {preview ? (
                <p className="font-display text-xs text-muted">
                  Sample ($10 cost / $20 THS retail):{" "}
                  {preview.kind === "computed" ? (
                    <span className="font-medium tabular-nums text-ink">
                      {money(preview.price)}
                      {preview.marginPercent !== null
                        ? ` (${preview.marginPercent.toFixed(1)}% margin)`
                        : ""}
                    </span>
                  ) : (
                    <span>{preview.note}</span>
                  )}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 rounded-b-lg border-t border-border bg-surface px-5 py-3 font-display text-sm">
          <div className="mr-auto min-w-0">
            <NoticeLine notice={activeNotice} />
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={command.busy}
            className="h-10 rounded-md px-3 font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink disabled:opacity-60"
          >
            Cancel
          </button>
          <button className={primaryButton} disabled={command.busy}>
            {command.busy ? "Creating…" : "Create storefront"}
          </button>
        </div>
      </form>
    </Panel>
  );
}

function SkeletonRows() {
  return Array.from({ length: 5 }, (_, index) => (
    <tr key={index} className="border-b border-border" aria-hidden="true">
      <td className="py-3 pr-4">
        <div className="animate-pulse space-y-1.5">
          <div className="h-3.5 w-44 rounded-sm bg-surface-raised" />
          <div className="h-3 w-24 rounded-sm bg-surface" />
        </div>
      </td>
      <td className="pr-4">
        <div className="h-5 w-16 animate-pulse rounded-sm bg-surface" />
      </td>
      <td className="pr-4">
        <div className="h-5 w-28 animate-pulse rounded-sm bg-surface" />
      </td>
      <td className="hidden pr-4 md:table-cell">
        <div className="h-3.5 w-28 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="pr-4">
        <div className="ml-auto h-3.5 w-10 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td>
        <div className="ml-auto h-3.5 w-10 animate-pulse rounded-sm bg-surface-raised" />
      </td>
    </tr>
  ));
}
