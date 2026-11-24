"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { BackLink, PageSkeleton, Stat } from "@/components/panels";
import {
  Badge,
  Empty,
  Tabs,
  linkClass,
  secondaryButton,
} from "@/components/ui";
import { ApiTab } from "./api-tab";
import { CatalogTab } from "./catalog-tab";
import { OverviewTab } from "./overview-tab";
import { PricingTab } from "./pricing-tab";
import type { StorefrontWorkspaceData } from "./types";

const STOREFRONT_TABS = [
  { id: "overview", label: "Overview & Settings" },
  { id: "catalog", label: "Catalog" },
  { id: "pricing", label: "Pricing" },
  { id: "api", label: "API & Webhooks" },
] as const;

type StorefrontTabId = (typeof STOREFRONT_TABS)[number]["id"];

function tabFromParam(raw: string | null): StorefrontTabId {
  return STOREFRONT_TABS.find((tab) => tab.id === raw)?.id ?? "overview";
}

function tabHref(pathname: string, tab: StorefrontTabId): string {
  return tab === "overview" ? pathname : `${pathname}?tab=${tab}`;
}

export default function StorefrontDetailPage() {
  const { id } = useParams<{ id: Id<"storefronts"> }>();
  const pathname = usePathname();
  const params = useSearchParams();
  const data = useQuery(api.storefronts.detail, { storefrontId: id });

  if (data === undefined) {
    return <PageSkeleton label="Loading storefront" />;
  }
  if (!data) {
    return (
      <div className="space-y-3">
        <Empty>This storefront does not exist.</Empty>
        <Link href="/storefronts" className={linkClass}>
          Back to storefronts
        </Link>
      </div>
    );
  }

  const currentTab = tabFromParam(params.get("tab"));
  const { storefront, client, counts, overrideCounts } = data;
  const workspaceData: StorefrontWorkspaceData | null = client
    ? { ...data, client }
    : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <BackLink href="/storefronts">Storefronts</BackLink>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight [text-wrap:balance]">
            {storefront.name}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 font-display text-sm text-ink-secondary">
            <span className="tabular-nums text-muted">{storefront.slug}</span>
            <span className="text-border-strong" aria-hidden="true">
              ·
            </span>
            <Badge
              tone={storefront.status === "active" ? "positive" : "caution"}
            >
              {storefront.status === "active" ? "Active" : "Paused"}
            </Badge>
            {storefront.convergenceState === "running" ? (
              <Badge tone="info">Syncing…</Badge>
            ) : null}
            {client ? (
              <>
                <span className="text-border-strong" aria-hidden="true">
                  ·
                </span>
                <Link href={`/clients/${client._id}`} className={linkClass}>
                  Client: {client.name}
                </Link>
              </>
            ) : null}
          </div>
        </div>
        {client ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/clients/${client._id}`} className={secondaryButton}>
              View client profile
            </Link>
          </div>
        ) : null}
      </header>

      <dl className="grid grid-cols-2 gap-4 rounded-lg bg-surface px-5 py-4 font-display sm:grid-cols-3 lg:grid-cols-5">
        <Stat
          label="Active products"
          value={counts.activeProductCount.toLocaleString()}
        />
        <Stat
          label="Active SKUs"
          value={counts.activeListingCount.toLocaleString()}
        />
        <Stat
          label="In-stock products"
          value={counts.inStockProductCount.toLocaleString()}
        />
        <Stat
          label="Active brands"
          value={counts.brandCount.toLocaleString()}
        />
        <Stat
          label="Catalog overrides"
          value={overrideCounts.total.toLocaleString()}
        />
      </dl>

      <div className="border-b border-border pb-3">
        <Tabs
          label="Storefront workspace"
          items={STOREFRONT_TABS.map((tab) => ({
            href: tabHref(pathname, tab.id),
            label: tab.label,
            active: tab.id === currentTab,
          }))}
        />
      </div>

      {!workspaceData ? (
        <Empty>
          This storefront is missing its linked client record and cannot be
          edited.
        </Empty>
      ) : currentTab === "overview" ? (
        <OverviewTab data={workspaceData} />
      ) : currentTab === "catalog" ? (
        <CatalogTab data={workspaceData} />
      ) : currentTab === "pricing" ? (
        <PricingTab data={workspaceData} />
      ) : (
        <ApiTab data={workspaceData} />
      )}
    </div>
  );
}
