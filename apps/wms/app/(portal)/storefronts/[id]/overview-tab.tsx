"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Card, Panel, SaveBar } from "@/components/panels";
import {
  Badge,
  Field,
  inputClass,
  linkClass,
  textareaClass,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import {
  formatCatalogRuleSummary,
  formatPricingRuleModifiers,
  formatPricingRuleSummary,
} from "@/lib/storefront-format";
import type { StorefrontWorkspaceData } from "./types";

type Command = ReturnType<typeof useCommand>;

export function OverviewTab({ data }: { data: StorefrontWorkspaceData }) {
  const command = useCommand();
  const { storefront, client } = data;
  const savedKey = JSON.stringify([
    storefront._id,
    storefront.name,
    storefront.status,
    storefront.paymentNote,
    client.contactEmail,
    client.listsOtc,
    client.listsProviderOnly,
    client.packingSlipName,
    client.hideSupplierIdentity,
  ]);
  const pricingModifiers = formatPricingRuleModifiers(client.pricingRule);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Panel
        title="Storefront settings"
        description="Manage identity, catalog eligibility, and fulfillment preferences for this storefront client."
      >
        <SettingsForm key={savedKey} data={data} command={command} />
      </Panel>

      <aside className="min-w-0 space-y-6" aria-label="Storefront summary">
        <Card title="Connection summary">
          <dl className="space-y-3 font-display text-sm">
            <div>
              <dt className="text-xs text-muted">Slug</dt>
              <dd className="mt-0.5 tabular-nums text-ink">{storefront.slug}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Linked client</dt>
              <dd className="mt-0.5">
                <Link href={`/clients/${client._id}`} className={linkClass}>
                  {client.name}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Catalog rule</dt>
              <dd className="mt-0.5 text-ink">
                {formatCatalogRuleSummary(client.catalogRule)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Default pricing</dt>
              <dd className="mt-0.5 text-ink">
                {formatPricingRuleSummary(client.pricingRule)}
                {pricingModifiers.length > 0 ? (
                  <span className="mt-0.5 block text-xs text-muted">
                    {pricingModifiers.join(" · ")}
                  </span>
                ) : null}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Listing convergence</dt>
              <dd className="mt-1">
                <Badge
                  tone={
                    storefront.convergenceState === "running"
                      ? "info"
                      : "neutral"
                  }
                >
                  {storefront.convergenceState === "running"
                    ? "Syncing listings…"
                    : "Up to date"}
                </Badge>
              </dd>
            </div>
            <div className="border-t border-border pt-3 text-xs text-muted">
              Overrides: {data.overrideCounts.productInclude} products included,{" "}
              {data.overrideCounts.productExclude} excluded,{" "}
              {data.overrideCounts.skuInclude + data.overrideCounts.skuExclude}{" "}
              variant overrides.
            </div>
          </dl>
        </Card>
      </aside>
    </div>
  );
}

function SettingsForm({
  data,
  command,
}: {
  data: StorefrontWorkspaceData;
  command: Command;
}) {
  const { storefront, client } = data;
  const [name, setName] = useState(storefront.name);
  const [status, setStatus] = useState<"active" | "paused">(storefront.status);
  const [contactEmail, setContactEmail] = useState(client.contactEmail ?? "");
  const [listsOtc, setListsOtc] = useState(client.listsOtc);
  const [listsProviderOnly, setListsProviderOnly] = useState(
    client.listsProviderOnly,
  );
  const [packingSlipName, setPackingSlipName] = useState(
    client.packingSlipName ?? "",
  );
  const [hideSupplierIdentity, setHideSupplierIdentity] = useState(
    client.hideSupplierIdentity,
  );
  const [paymentNote, setPaymentNote] = useState(storefront.paymentNote ?? "");

  const dirty =
    name.trim() !== storefront.name ||
    status !== storefront.status ||
    contactEmail.trim() !== (client.contactEmail ?? "") ||
    listsOtc !== client.listsOtc ||
    listsProviderOnly !== client.listsProviderOnly ||
    packingSlipName.trim() !== (client.packingSlipName ?? "") ||
    hideSupplierIdentity !== client.hideSupplierIdentity ||
    paymentNote.trim() !== (storefront.paymentNote ?? "");

  function onReset() {
    setName(storefront.name);
    setStatus(storefront.status);
    setContactEmail(client.contactEmail ?? "");
    setListsOtc(client.listsOtc);
    setListsProviderOnly(client.listsProviderOnly);
    setPackingSlipName(client.packingSlipName ?? "");
    setHideSupplierIdentity(client.hideSupplierIdentity);
    setPaymentNote(storefront.paymentNote ?? "");
    command.setNotice(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await command.run(
      "storefront.updateSettings",
      {
        storefrontId: storefront._id,
        name: name.trim(),
        status,
        contactEmail: contactEmail.trim() || null,
        listsOtc,
        listsProviderOnly,
        packingSlipName: packingSlipName.trim() || null,
        hideSupplierIdentity,
        paymentNote: paymentNote.trim() || null,
      },
      (result) =>
        result.converged
          ? "Settings saved. Storefront listings are re-converging."
          : "Settings saved.",
    );
  }

  return (
    <form onSubmit={onSubmit} onReset={onReset}>
      <div className="space-y-5 px-5 pb-5">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <Field label="Storefront name">
            <input
              name="name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Status">
            <select
              name="status"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as "active" | "paused")
              }
              className={inputClass}
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
            </select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Contact email">
            <input
              name="contactEmail"
              type="email"
              autoComplete="off"
              placeholder="ops@clinic.com"
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Packing slip name">
            <input
              name="packingSlipName"
              placeholder="Optional name on packing slips"
              value={packingSlipName}
              onChange={(event) => setPackingSlipName(event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <fieldset className="space-y-2.5 rounded-md border border-border bg-surface/50 p-4 font-display text-sm">
          <legend className="px-1 text-ink-secondary">
            Distribution eligibility
          </legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <label className="inline-flex items-center gap-2 text-ink">
              <input
                type="checkbox"
                checked={listsOtc}
                onChange={(event) => setListsOtc(event.target.checked)}
                className="size-4 accent-primary"
              />
              Allow OTC products
            </label>
            <label className="inline-flex items-center gap-2 text-ink">
              <input
                type="checkbox"
                checked={listsProviderOnly}
                onChange={(event) => setListsProviderOnly(event.target.checked)}
                className="size-4 accent-primary"
              />
              Allow provider-only products
            </label>
          </div>
          <p className="text-xs text-muted">
            Changing status or distribution eligibility pauses or re-converges
            this storefront&apos;s listings in the background.
          </p>
        </fieldset>

        <div className="font-display text-sm">
          <label className="inline-flex items-center gap-2 text-ink">
            <input
              type="checkbox"
              checked={hideSupplierIdentity}
              onChange={(event) =>
                setHideSupplierIdentity(event.target.checked)
              }
              className="size-4 accent-primary"
            />
            Hide Total Health Supply identity on packing slips
          </label>
        </div>

        <Field
          label="Payment note"
          hint="Internal billing or checkout note shown on this storefront record."
        >
          <textarea
            name="paymentNote"
            value={paymentNote}
            onChange={(event) => setPaymentNote(event.target.value)}
            placeholder="Optional payment terms or settlement notes"
            className={textareaClass}
          />
        </Field>
      </div>

      <SaveBar
        label="Save settings"
        dirty={dirty}
        busy={command.busy}
        notice={command.notice}
        disabled={name.trim() === ""}
      />
    </form>
  );
}
