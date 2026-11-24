"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { Card, CardNotice, Panel, SaveBar } from "@/components/panels";
import {
  Badge,
  Empty,
  Field,
  Table,
  dangerButton,
  inputClass,
  linkClass,
  primaryButton,
  secondaryButton,
  when,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import type { StorefrontWorkspaceData } from "./types";

type ApiScope = "catalog:read" | "orders:write" | "orders:read";

const SCOPE_OPTIONS: ReadonlyArray<{
  scope: ApiScope;
  label: string;
  description: string;
}> = [
  {
    scope: "catalog:read",
    label: "catalog:read",
    description: "Read offered products, variant SKUs, and pricing",
  },
  {
    scope: "orders:write",
    label: "orders:write",
    description: "Submit fulfillment orders for this storefront",
  },
  {
    scope: "orders:read",
    label: "orders:read",
    description: "Read order status and shipment tracking",
  },
];

const DEFAULT_SCOPES: ApiScope[] = [
  "catalog:read",
  "orders:write",
  "orders:read",
];

type RevealedKey = {
  label: string;
  prefix: string;
  rawKey: string;
};

function CopyButton({
  value,
  label = "Copy",
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void onCopy()}
      className={`${secondaryButton} h-8 px-3 text-xs`}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

function SecretBanner({
  title,
  warning,
  value,
  onDismiss,
}: {
  title: string;
  warning: string;
  value: string;
  onDismiss: () => void;
}) {
  return (
    <div
      role="status"
      className="mx-5 mb-5 rounded-md border border-primary/40 bg-primary-subtle/50 p-4 font-display text-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-ink">{title}</p>
          <p className="mt-0.5 text-xs text-ink-secondary">{warning}</p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-medium text-ink-secondary hover:text-ink"
        >
          Dismiss
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto rounded border border-border bg-bg px-3 py-2 font-mono text-xs text-ink">
          {value}
        </code>
        <CopyButton value={value} />
      </div>
    </div>
  );
}

export function ApiTab({ data }: { data: StorefrontWorkspaceData }) {
  const info = useQuery(api.clientApi.connectionInfo, {
    storefrontId: data.storefront._id,
  });

  if (info === undefined) {
    return (
      <div className="rounded-lg border border-border bg-bg p-5">
        <Empty>Loading API keys and webhook settings…</Empty>
      </div>
    );
  }

  if (info === null) {
    return (
      <div className="rounded-lg border border-border bg-bg p-5">
        <Empty>This storefront could not be loaded.</Empty>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ApiKeysPanel storefrontId={data.storefront._id} keys={info.keys} />
      <WebhooksPanel
        storefrontId={data.storefront._id}
        webhook={info.webhook}
        deliveries={info.deliveries}
      />
      <EndpointReferenceCard storefrontSlug={data.storefront.slug} />
    </div>
  );
}

type ConnectionInfo = NonNullable<
  ReturnType<typeof useQuery<typeof api.clientApi.connectionInfo>>
>;

function ApiKeysPanel({
  storefrontId,
  keys,
}: {
  storefrontId: Id<"storefronts">;
  keys: ConnectionInfo["keys"];
}) {
  const createCommand = useCommand();
  const revokeCommand = useCommand();
  const [label, setLabel] = useState("");
  const [scopes, setScopes] = useState<ApiScope[]>(DEFAULT_SCOPES);
  const [revealed, setRevealed] = useState<RevealedKey | null>(null);
  const [revokingId, setRevokingId] = useState<Id<"clientApiKeys"> | null>(
    null,
  );

  function toggleScope(scope: ApiScope) {
    setScopes((current) =>
      current.includes(scope)
        ? current.filter((item) => item !== scope)
        : [...current, scope],
    );
  }

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = label.trim();
    if (!trimmed || scopes.length === 0) return;
    const outcome = await createCommand.run(
      "storefront.createApiKey",
      {
        storefrontId,
        label: trimmed,
        scopes,
      },
      (result) => `Created API key "${result.label}".`,
    );
    if (outcome.ok) {
      setRevealed({
        label: outcome.result.label,
        prefix: outcome.result.prefix,
        rawKey: outcome.result.rawKey,
      });
      setLabel("");
      setScopes(DEFAULT_SCOPES);
    }
  }

  async function onRevoke(keyId: Id<"clientApiKeys">, keyLabel: string) {
    setRevokingId(keyId);
    try {
      await revokeCommand.run(
        "storefront.revokeApiKey",
        { keyId, storefrontId },
        () => `Revoked API key "${keyLabel}".`,
      );
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <Panel
      title="API keys"
      description="Issue scoped Bearer keys for this storefront's external integration. Only SHA-256 hashes are stored."
    >
      {revealed ? (
        <SecretBanner
          title={`New API key: ${revealed.label}`}
          warning="Copy this key now. It is shown only once and cannot be viewed again after you leave or dismiss this banner."
          value={revealed.rawKey}
          onDismiss={() => setRevealed(null)}
        />
      ) : null}

      <form
        onSubmit={(event) => void onCreate(event)}
        className="space-y-4 border-b border-border px-5 pb-5"
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <Field
            label="Key label"
            hint="Name the integration or environment using this credential."
          >
            <input
              name="label"
              required
              maxLength={80}
              placeholder="Production storefront"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              className={inputClass}
            />
          </Field>
          <button
            type="submit"
            disabled={
              createCommand.busy || label.trim() === "" || scopes.length === 0
            }
            className={primaryButton}
          >
            {createCommand.busy ? "Creating…" : "Create API key"}
          </button>
        </div>

        <fieldset className="space-y-2 rounded-md border border-border bg-surface/50 p-4 font-display text-sm">
          <legend className="px-1 text-ink-secondary">Scopes</legend>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {SCOPE_OPTIONS.map((option) => (
              <label
                key={option.scope}
                className="flex items-start gap-2 text-ink"
              >
                <input
                  type="checkbox"
                  checked={scopes.includes(option.scope)}
                  onChange={() => toggleScope(option.scope)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>
                  <span className="block font-mono text-xs font-medium">
                    {option.label}
                  </span>
                  <span className="block text-xs text-muted">
                    {option.description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <CardNotice notice={createCommand.notice} />
      </form>

      <div className="p-5">
        {keys.length === 0 ? (
          <Empty>No API keys have been issued for this storefront yet.</Empty>
        ) : (
          <Table
            head={[
              "Label",
              "Prefix",
              "Scopes",
              "Created",
              "Last used",
              "Status",
              "Actions",
            ]}
          >
            {keys.map((key) => {
              const revoked = key.revokedAt !== null;
              return (
                <tr key={key._id} className="border-b border-border last:border-0">
                  <td className="py-3 pr-4 font-medium text-ink">{key.label}</td>
                  <td className="py-3 pr-4">
                    <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs text-ink-secondary">
                      {key.prefix}…
                    </code>
                  </td>
                  <td className="py-3 pr-4">
                    <div className="flex flex-wrap gap-1">
                      {key.scopes.map((scope) => (
                        <Badge key={scope} tone="neutral">
                          {scope}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-xs text-ink-secondary">
                    {when(key.createdAt)}
                  </td>
                  <td className="py-3 pr-4 text-xs text-ink-secondary">
                    {key.lastUsedAt !== null ? when(key.lastUsedAt) : "Never"}
                  </td>
                  <td className="py-3 pr-4">
                    {revoked ? (
                      <div>
                        <Badge tone="neutral">Revoked</Badge>
                        <span className="mt-0.5 block text-xs text-muted">
                          {when(key.revokedAt!)}
                        </span>
                      </div>
                    ) : (
                      <Badge tone="positive">Active</Badge>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    {revoked ? (
                      <span className="text-xs text-muted">—</span>
                    ) : (
                      <button
                        type="button"
                        disabled={revokeCommand.busy && revokingId === key._id}
                        onClick={() => void onRevoke(key._id, key.label)}
                        className={`${dangerButton} h-8 px-3 text-xs`}
                      >
                        {revokeCommand.busy && revokingId === key._id
                          ? "Revoking…"
                          : "Revoke"}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
        <CardNotice notice={revokeCommand.notice} />
      </div>
    </Panel>
  );
}

function WebhooksPanel({
  storefrontId,
  webhook,
  deliveries,
}: {
  storefrontId: Id<"storefronts">;
  webhook: ConnectionInfo["webhook"];
  deliveries: ConnectionInfo["deliveries"];
}) {
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const formKey = JSON.stringify([
    storefrontId,
    webhook.url,
    webhook.enabled,
  ]);

  return (
    <Panel
      title="Webhooks"
      description="Send signed order.shipped events over HTTPS when warehouse staff dispatch orders for this storefront."
    >
      {revealedSecret ? (
        <SecretBanner
          title="Webhook signing secret"
          warning="Store this secret to verify X-THS-Signature headers. It is shown only once and cannot be retrieved later."
          value={revealedSecret}
          onDismiss={() => setRevealedSecret(null)}
        />
      ) : null}

      <WebhookSettingsForm
        key={formKey}
        storefrontId={storefrontId}
        webhook={webhook}
        onSecretRevealed={setRevealedSecret}
      />

      <div className="border-t border-border p-5">
        <h3 className="mb-3 font-display text-sm font-semibold text-ink">
          Recent order.shipped deliveries
        </h3>
        {deliveries.length === 0 ? (
          <Empty>No webhook deliveries have been recorded yet.</Empty>
        ) : (
          <Table
            head={[
              "Created",
              "Order",
              "Event",
              "Status",
              "Attempts",
              "HTTP",
              "Detail",
            ]}
          >
            {deliveries.map((delivery) => {
              const tone =
                delivery.state === "delivered"
                  ? "positive"
                  : delivery.state === "pending"
                    ? "info"
                    : "critical";
              return (
                <tr
                  key={delivery._id}
                  className="border-b border-border last:border-0"
                >
                  <td className="py-3 pr-4 text-xs text-ink-secondary">
                    {when(delivery.createdAt)}
                  </td>
                  <td className="py-3 pr-4">
                    <Link
                      href={`/orders/${delivery.orderId}`}
                      className={linkClass}
                    >
                      View order
                    </Link>
                  </td>
                  <td className="py-3 pr-4 font-mono text-xs text-ink">
                    {delivery.event}
                  </td>
                  <td className="py-3 pr-4">
                    <Badge tone={tone}>{delivery.state}</Badge>
                  </td>
                  <td className="py-3 pr-4 text-xs text-ink-secondary">
                    {delivery.attempts}
                  </td>
                  <td className="py-3 pr-4 text-xs text-ink-secondary">
                    {delivery.lastStatus ?? "—"}
                  </td>
                  <td className="py-3 text-xs text-ink-secondary">
                    {delivery.lastError ?? delivery.url}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </div>
    </Panel>
  );
}

function WebhookSettingsForm({
  storefrontId,
  webhook,
  onSecretRevealed,
}: {
  storefrontId: Id<"storefronts">;
  webhook: ConnectionInfo["webhook"];
  onSecretRevealed: (secret: string) => void;
}) {
  const saveCommand = useCommand();
  const rotateCommand = useCommand();
  const [url, setUrl] = useState(webhook.url ?? "");
  const [enabled, setEnabled] = useState(webhook.enabled);

  const normalizedUrl = url.trim();
  const dirty =
    normalizedUrl !== (webhook.url ?? "") || enabled !== webhook.enabled;

  function onReset() {
    setUrl(webhook.url ?? "");
    setEnabled(webhook.enabled);
    saveCommand.setNotice(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const outcome = await saveCommand.run(
      "storefront.updateWebhook",
      {
        storefrontId,
        webhookUrl: normalizedUrl || null,
        webhookEnabled: enabled,
        rotateSecret: false,
      },
      (result) =>
        result.webhookSecret
          ? "Webhook settings saved and signing secret generated."
          : "Webhook settings saved.",
    );
    if (outcome.ok && outcome.result.webhookSecret) {
      onSecretRevealed(outcome.result.webhookSecret);
    }
  }

  async function onRotateSecret() {
    const outcome = await rotateCommand.run(
      "storefront.updateWebhook",
      {
        storefrontId,
        webhookUrl: normalizedUrl || null,
        webhookEnabled: enabled,
        rotateSecret: true,
      },
      () => "Signing secret rotated. Update your webhook receiver now.",
    );
    if (outcome.ok && outcome.result.webhookSecret) {
      onSecretRevealed(outcome.result.webhookSecret);
    }
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} onReset={onReset}>
      <div className="space-y-4 px-5 pb-5">
        <Field
          label="Webhook URL"
          hint="Must be a public HTTPS URL with no embedded credentials."
        >
          <input
            name="webhookUrl"
            type="url"
            placeholder="https://storefront.example.com/webhooks/ths"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className={inputClass}
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-surface/50 p-4 font-display text-sm">
          <label className="inline-flex items-center gap-2 text-ink">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
              className="size-4 accent-primary"
            />
            Deliver order.shipped webhooks on dispatch
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={webhook.hasSecret ? "positive" : "neutral"}>
              {webhook.hasSecret ? "Signing secret set" : "No secret yet"}
            </Badge>
            <button
              type="button"
              disabled={
                rotateCommand.busy ||
                saveCommand.busy ||
                (!webhook.hasSecret && normalizedUrl === "")
              }
              onClick={() => void onRotateSecret()}
              className={`${secondaryButton} h-8 px-3 text-xs`}
            >
              {rotateCommand.busy ? "Rotating…" : "Rotate signing secret"}
            </button>
          </div>
        </div>

        <CardNotice notice={rotateCommand.notice} />
      </div>

      <SaveBar
        label="Save webhook"
        dirty={dirty}
        busy={saveCommand.busy}
        notice={saveCommand.notice}
        disabled={enabled && normalizedUrl === ""}
      />
    </form>
  );
}

function EndpointReferenceCard({
  storefrontSlug,
}: {
  storefrontSlug: string;
}) {
  const baseUrl =
    process.env.NEXT_PUBLIC_CONVEX_SITE_URL?.trim().replace(/\/+$/, "") ||
    "https://<deployment>.convex.site";

  const examples: ReadonlyArray<{ title: string; command: string }> = [
    {
      title: "List grouped catalog products (catalog:read)",
      command: `curl -sS "${baseUrl}/api/v1/catalog?limit=24" \\\n  -H "Authorization: Bearer $THS_API_KEY"`,
    },
    {
      title: "List flat offered SKUs (catalog:read)",
      command: `curl -sS "${baseUrl}/api/v1/catalog/skus?limit=50" \\\n  -H "Authorization: Bearer $THS_API_KEY"`,
    },
    {
      title: "Fetch one product by SKU or slug (catalog:read)",
      command: `curl -sS "${baseUrl}/api/v1/catalog/product?sku=GLV-NIT-300" \\\n  -H "Authorization: Bearer $THS_API_KEY"`,
    },
    {
      title: "Submit a fulfillment order (orders:write)",
      command: `curl -sS -X POST "${baseUrl}/api/v1/orders" \\\n  -H "Authorization: Bearer $THS_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"externalOrderId":"${storefrontSlug.toUpperCase()}-1001","shipTo":{"name":"Ada Buyer","address1":"1 Main St","city":"Irvine","state":"CA","postcode":"92618","country":"US"},"items":[{"sku":"GLV-NIT-300","quantity":2,"sellUnitPrice":14.99}]}'`,
    },
    {
      title: "Check order status and tracking (orders:read)",
      command: `curl -sS "${baseUrl}/api/v1/orders?externalOrderId=${storefrontSlug.toUpperCase()}-1001" \\\n  -H "Authorization: Bearer $THS_API_KEY"`,
    },
  ];

  return (
    <Card title="Endpoint reference">
      <div className="space-y-4 font-display text-sm">
        <p className="text-ink-secondary">
          Base URL:{" "}
          <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs text-ink">
            {baseUrl}
          </code>
          . Authenticate every request with{" "}
          <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs text-ink">
            Authorization: Bearer &lt;key&gt;
          </code>
          .
        </p>

        <div className="space-y-3">
          {examples.map((example) => (
            <div
              key={example.title}
              className="rounded-md border border-border bg-surface/50 p-3"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-secondary">
                  {example.title}
                </span>
                <CopyButton value={example.command} />
              </div>
              <pre className="overflow-x-auto rounded bg-bg p-3 font-mono text-xs text-ink">
                <code>{example.command}</code>
              </pre>
            </div>
          ))}
        </div>

        <p className="text-xs text-muted">
          Webhook deliveries include{" "}
          <code className="font-mono">X-THS-Timestamp</code> and{" "}
          <code className="font-mono">X-THS-Signature</code> computed as{" "}
          <code className="font-mono">
            sha256=HMAC-SHA256(secret, &quot;&lt;timestamp&gt;.&lt;rawBody&gt;&quot;)
          </code>
          .
        </p>
      </div>
    </Card>
  );
}
