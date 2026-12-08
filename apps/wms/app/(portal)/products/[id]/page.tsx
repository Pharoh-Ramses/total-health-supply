"use client";

import { useQuery } from "convex/react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import type { FunctionReturnType } from "convex/server";
import {
  Badge,
  Empty,
  Field,
  inputClass,
  linkClass,
  money,
  ProductStatusBadge,
  secondaryButton,
  textareaClass,
} from "@/components/ui";
import {
  Affixed,
  BackLink,
  Card,
  CardNotice,
  PageSkeleton,
  Panel,
  SaveBar,
  Stat,
} from "@/components/panels";
import { useCommand } from "@/components/use-command";

import { type CategoryOption } from "@/components/category-search";
import { CategoryPicker } from "./category-picker";

type Detail = NonNullable<FunctionReturnType<typeof api.skus.productDetail>>;
type Product = Detail["product"];
type Command = ReturnType<typeof useCommand>;

type UploadReply = { storageId: Id<"_storage"> };
function isUploadReply(value: unknown): value is UploadReply {
  return (
    typeof value === "object" &&
    value !== null &&
    "storageId" in value &&
    typeof value.storageId === "string" &&
    /^[a-zA-Z0-9]+$/.test(value.storageId)
  );
}

export default function ProductDetailPage() {
  const { id } = useParams<{ id: Id<"skus"> }>();
  const data = useQuery(api.skus.productDetail, { skuId: id });
  const categories = useQuery(api.skus.categoryOptions, {});
  if (data === undefined) return <PageSkeleton label="Loading product" />;
  if (!data)
    return (
      <div className="space-y-3">
        <Empty>This product does not exist or was deleted.</Empty>
        <Link href="/products" className={linkClass}>
          Back to products
        </Link>
      </div>
    );
  const p = data.product;
  const archived = p.status === "archived";
  const listed = data.listing?.listed ?? false;
  return (
    <div className="space-y-6">
      <header>
        <BackLink href="/products">Products</BackLink>
        <h1 className="mt-2 max-w-[40ch] font-display text-3xl font-semibold tracking-tight">
          {p.title}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 font-display text-sm">
          <span className="tabular-nums text-ink-secondary">SKU {p.sku}</span>
          {p.variantLabel && data.variants.length > 1 ? (
            <>
              <span className="text-border-strong" aria-hidden="true">
                ·
              </span>
              <span className="text-ink-secondary">{p.variantLabel}</span>
            </>
          ) : null}
          <span className="text-border-strong" aria-hidden="true">
            ·
          </span>
          <ProductStatusBadge status={p.status} />
          <Badge tone={listed ? "info" : "neutral"}>
            {listed ? "On THS website" : "Not on website"}
          </Badge>
          {data.variants.length > 1 ? (
            <Badge tone="neutral">{data.variants.length} variants</Badge>
          ) : null}
        </div>
      </header>

      {archived ? <ArchivedBanner skuId={p._id} /> : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {data.variants.length > 1 ? (
            <VariantsPanel
              groupTitle={data.productGroup?.title ?? p.title}
              currentSkuId={p._id}
              variants={data.variants}
            />
          ) : null}
          <DetailsPanel product={p} archived={archived} />
          <ListingPanel data={data} options={categories} archived={archived} />
          <QuickBooksPanel product={p} archived={archived} />
        </div>
        <aside className="space-y-6" aria-label="Product status">
          <WebsiteCard data={data} />
          <StockCard data={data} />
          <PhotoCard product={p} archived={archived} />
          {archived ? null : <ArchiveCard skuId={p._id} />}
        </aside>
      </div>
    </div>
  );
}

function VariantsPanel({
  groupTitle,
  currentSkuId,
  variants,
}: {
  groupTitle: string;
  currentSkuId: Id<"skus">;
  variants: Detail["variants"];
}) {
  return (
    <Panel
      title={`Variants (${variants.length})`}
      description={`Sibling SKUs grouped under ${groupTitle}.`}
    >
      <div className="max-h-80 overflow-x-auto overflow-y-auto border-t border-border">
        <table className="w-full text-left font-display text-sm">
          <thead className="sticky top-0 border-b border-border bg-surface text-xs text-muted">
            <tr>
              <th scope="col" className="py-2 pl-5 pr-4 font-medium">
                Variant
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                SKU
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Status
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Website
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Price
              </th>
              <th
                scope="col"
                className="whitespace-nowrap py-2 pr-5 text-right font-medium"
              >
                Free stock
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {variants.map((variant) => {
              const current = variant._id === currentSkuId;
              return (
                <tr
                  key={variant._id}
                  className={
                    current ? "bg-primary-subtle/50" : "hover:bg-surface"
                  }
                >
                  <td className="py-2.5 pl-5 pr-4">
                    <div className="flex items-center gap-2">
                      {current ? (
                        <span className="font-medium text-ink">
                          {variant.variantLabel}
                        </span>
                      ) : (
                        <Link
                          href={`/products/${variant._id}`}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          {variant.variantLabel}
                        </Link>
                      )}
                      {current ? <Badge tone="info">Current</Badge> : null}
                    </div>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4 tabular-nums text-ink-secondary">
                    {variant.sku}
                  </td>
                  <td className="py-2.5 pr-4">
                    <ProductStatusBadge status={variant.status} />
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4">
                    <span
                      className={`inline-flex items-center gap-1.5 ${variant.listed ? "text-ink-secondary" : "text-muted"}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-1.5 rounded-full ${variant.listed ? "bg-accent" : "border border-muted"}`}
                      />
                      {variant.listed ? "On website" : "Hidden"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums text-ink">
                    {money(variant.retailPrice)}
                  </td>
                  <td
                    className={`whitespace-nowrap py-2.5 pr-5 text-right tabular-nums ${variant.available > 0 ? "font-medium text-ink" : "text-muted"}`}
                  >
                    {variant.available.toLocaleString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function DetailsPanel({
  product: p,
  archived,
}: {
  product: Product;
  archived: boolean;
}) {
  const command = useCommand();
  const saved = [
    p.title,
    p.brand,
    p.variantLabel,
    p.gtin,
    p.description,
    p.distributionClass,
    p.status,
    p.weightOz,
    p.lowStockThreshold,
  ];
  return (
    <Panel title="Product details">
      <DetailsForm
        key={p._id + JSON.stringify(saved)}
        product={p}
        archived={archived}
        command={command}
      />
    </Panel>
  );
}

function DetailsForm({
  product: p,
  archived,
  command,
}: {
  product: Product;
  archived: boolean;
  command: Command;
}) {
  const [dirty, setDirty] = useState(false);
  const [description, setDescription] = useState(p.description ?? "");
  return (
    <form
      onInput={() => setDirty(true)}
      onReset={() => {
        setDescription(p.description ?? "");
        setDirty(false);
      }}
      onSubmit={async (event) => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        const distributionClass = f.get("distributionClass");
        const status = f.get("status");
        if (
          distributionClass !== "otc" &&
          distributionClass !== "provider_only" &&
          distributionClass !== "restricted" &&
          distributionClass !== "unclassified"
        )
          return;
        if (status !== "active" && status !== "draft") return;
        const outcome = await command.run(
          "product.edit",
          {
            skuId: p._id,
            changes: {
              title: String(f.get("title")),
              description: description || null,
              brand: String(f.get("brand")) || null,
              variantLabel: String(f.get("variantLabel")) || null,
              gtin: String(f.get("gtin")) || null,
              distributionClass,
              status,
              weightOz:
                f.get("weightOz") === "" ? null : Number(f.get("weightOz")),
              lowStockThreshold:
                f.get("threshold") === "" ? null : Number(f.get("threshold")),
            },
          },
          () => "Details saved.",
        );
        if (outcome.ok) setDirty(false);
      }}
    >
      <fieldset
        disabled={archived}
        className="min-w-0 grid gap-4 px-5 pb-5 sm:grid-cols-6"
      >
        <div className="sm:col-span-6">
          <Field
            label="Name"
            hint={`The website address stays /products/${p.slug} when the name changes.`}
          >
            <input
              className={inputClass}
              name="title"
              defaultValue={p.title}
              required
            />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Brand">
            <input
              className={inputClass}
              name="brand"
              defaultValue={p.brand ?? ""}
            />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Distribution">
            <select
              className={inputClass}
              name="distributionClass"
              defaultValue={p.distributionClass}
            >
              <option value="unclassified">Unclassified</option>
              <option value="otc">OTC</option>
              <option value="provider_only">Provider only</option>
              <option value="restricted">
                Restricted: controlled, compounded, or peptide
              </option>
            </select>
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Status">
            <select
              className={inputClass}
              name="status"
              defaultValue={archived ? "draft" : p.status}
            >
              <option value="draft">Draft</option>
              <option value="active">Active</option>
            </select>
          </Field>
        </div>
        <div className="sm:col-span-3">
          <Field
            label="Variant label"
            hint="Distinguishes this SKU among sibling variants."
          >
            <input
              className={inputClass}
              name="variantLabel"
              defaultValue={p.variantLabel ?? ""}
              placeholder="e.g. Small, 30mL Vial, Box of 100"
            />
          </Field>
        </div>
        <div className="sm:col-span-3">
          <Field
            label="UPC / GTIN"
            hint="Optional barcode identifier for this SKU."
          >
            <input
              className={`${inputClass} tabular-nums`}
              name="gtin"
              inputMode="numeric"
              defaultValue={p.gtin ?? ""}
              placeholder="e.g. 00382903284125"
            />
          </Field>
        </div>
        <div className="sm:col-span-6">
          <DescriptionField value={description} onChange={setDescription} />
        </div>
        <div className="sm:col-span-3">
          <Field
            label="Unit weight"
            hint="Required before an order can be sent to ShipStation."
          >
            <Affixed suffix="oz">
              <input
                className={`${inputClass} pr-10 tabular-nums`}
                name="weightOz"
                type="number"
                min="0.01"
                step="any"
                defaultValue={p.weightOz ?? ""}
              />
            </Affixed>
          </Field>
        </div>
        <div className="sm:col-span-3">
          <Field
            label="Low stock threshold"
            hint="Flag the product when free stock reaches this."
          >
            <Affixed suffix="units">
              <input
                className={`${inputClass} pr-14 tabular-nums`}
                name="threshold"
                type="number"
                min="0"
                step="1"
                defaultValue={p.lowStockThreshold ?? ""}
              />
            </Affixed>
          </Field>
        </div>
      </fieldset>
      <SaveBar
        label="Save details"
        dirty={dirty}
        busy={command.busy}
        notice={command.notice}
        disabled={archived}
      />
    </form>
  );
}

function DescriptionField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [mode, setMode] = useState<"write" | "preview">("write");
  return (
    <div className="font-display text-sm">
      <div className="mb-1 flex items-end justify-between gap-3">
        <label htmlFor="product-description" className="text-ink-secondary">
          Description
        </label>
        <div
          role="group"
          aria-label="Description view"
          className="inline-flex rounded-md border border-border p-0.5"
        >
          {(["write", "preview"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={mode === option}
              onClick={() => setMode(option)}
              className={[
                "rounded-sm px-2.5 py-1 text-xs font-medium",
                mode === option
                  ? "bg-surface-raised text-ink"
                  : "text-muted hover:text-ink",
              ].join(" ")}
            >
              {option === "write" ? "HTML" : "Preview"}
            </button>
          ))}
        </div>
      </div>
      <textarea
        id="product-description"
        className={`${textareaClass} min-h-40 font-mono text-[13px] leading-relaxed ${mode === "write" ? "" : "hidden"}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="<p>What the product is, what it is for, and what comes in the box.</p>"
      />
      {mode === "preview" ? (
        value.trim() === "" ? (
          <p className="flex min-h-40 items-center justify-center rounded-md border border-dashed border-border text-muted">
            No description yet.
          </p>
        ) : (
          <DescriptionPreview html={value} />
        )
      ) : null}
      <span className="mt-1 block text-xs text-muted">
        Shown on the product page of the website. Preview shows it without
        website styling.
      </span>
    </div>
  );
}

function DescriptionPreview({ html }: { html: string }) {
  const root = getComputedStyle(document.documentElement);
  const ink = root.getPropertyValue("--color-ink-secondary");
  const heading = root.getPropertyValue("--color-ink");
  const link = root.getPropertyValue("--color-primary");
  const doc = `<!doctype html><html><head><style>
    body{margin:0;padding:12px 14px;font:15px/1.65 Georgia,serif;color:${ink};background:transparent}
    h1,h2,h3,h4{color:${heading};font-family:system-ui,sans-serif;line-height:1.3}
    a{color:${link}} img{max-width:100%;height:auto} p:first-child{margin-top:0}
  </style></head><body>${html}</body></html>`;
  return (
    <iframe
      title="Description preview"
      sandbox=""
      srcDoc={doc}
      className="block h-64 w-full rounded-md border border-border bg-bg"
    />
  );
}

function ListingPanel({
  data,
  options,
  archived,
}: {
  data: Detail;
  options: CategoryOption[] | undefined;
  archived: boolean;
}) {
  const command = useCommand();
  const savedSlugs = data.categories.map((c) => c.slug);
  return (
    <Panel
      title="Website listing"
      description="Price and categories for the THS website. Customers browse and filter by these categories."
    >
      <ListingForm
        key={
          data.product._id +
          String(data.listing?.retailPrice) +
          savedSlugs.join()
        }
        skuId={data.product._id}
        price={data.listing?.retailPrice ?? null}
        savedSlugs={savedSlugs}
        options={options}
        archived={archived}
        command={command}
      />
    </Panel>
  );
}

function ListingForm({
  skuId,
  price,
  savedSlugs,
  options,
  archived,
  command,
}: {
  skuId: Id<"skus">;
  price: number | null;
  savedSlugs: string[];
  options: CategoryOption[] | undefined;
  archived: boolean;
  command: Command;
}) {
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState(savedSlugs);
  return (
    <form
      onInput={(event) => {
        if (
          event.target instanceof HTMLInputElement &&
          event.target.name === "price"
        )
          setDirty(true);
      }}
      onReset={() => {
        setSelected(savedSlugs);
        setDirty(false);
      }}
      onSubmit={async (event) => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        const outcome = await command.run(
          "product.setListing",
          {
            skuId,
            retailPrice: Number(f.get("price")),
            categorySlugs: selected,
          },
          () => "Price and categories saved.",
        );
        if (outcome.ok) setDirty(false);
      }}
    >
      <fieldset disabled={archived} className="min-w-0 grid gap-5 px-5 pb-5">
        <div className="max-w-56">
          <Field label="Retail price">
            <Affixed prefix="$">
              <input
                name="price"
                className={`${inputClass} pl-7 tabular-nums`}
                type="number"
                min="0"
                step="0.01"
                defaultValue={price ?? ""}
                required
              />
            </Affixed>
          </Field>
        </div>
        <CategoryPicker
          options={options}
          selected={selected}
          disabled={archived}
          onChange={(slugs) => {
            setSelected(slugs);
            setDirty(true);
          }}
        />
      </fieldset>
      <SaveBar
        label="Save listing"
        dirty={dirty}
        busy={command.busy}
        notice={command.notice}
        disabled={archived}
      />
    </form>
  );
}

function QuickBooksPanel({
  product: p,
  archived,
}: {
  product: Product;
  archived: boolean;
}) {
  const command = useCommand();
  return (
    <Panel
      title="QuickBooks item"
      description="The item ID belongs to one connected company and environment. Reconfirm it after changing the QuickBooks connection. Editing the description never changes this link."
    >
      <QuickBooksForm
        key={p.qboItemId ?? "no-link"}
        product={p}
        archived={archived}
        command={command}
      />
    </Panel>
  );
}

function QuickBooksForm({
  product: p,
  archived,
  command,
}: {
  product: Product;
  archived: boolean;
  command: Command;
}) {
  const [dirty, setDirty] = useState(false);
  return (
    <form
      onInput={(event) => {
        if (
          event.target instanceof HTMLInputElement &&
          event.target.name === "qboItemId"
        )
          setDirty(true);
      }}
      onReset={() => setDirty(false)}
      onSubmit={async (event) => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        const outcome = await command.run(
          "product.edit",
          {
            skuId: p._id,
            changes: { qboItemId: String(f.get("qboItemId")) || null },
          },
          () => "Item mapping saved for the current QuickBooks connection.",
        );
        if (outcome.ok) setDirty(false);
      }}
    >
      <fieldset disabled={archived} className="min-w-0 grid gap-3 px-5 pb-5">
        <div className="max-w-xs">
          <Field label="QuickBooks item ID">
            <input
              className={`${inputClass} tabular-nums`}
              name="qboItemId"
              inputMode="numeric"
              defaultValue={p.qboItemId ?? ""}
              placeholder="Not linked"
            />
          </Field>
        </div>
        {dirty ? (
          <label className="flex items-start gap-2.5 font-display text-sm text-ink-secondary">
            <input
              type="checkbox"
              required
              className="mt-1 size-4 accent-primary"
            />
            I checked this ID in the QuickBooks company that is connected now.
          </label>
        ) : null}
      </fieldset>
      <SaveBar
        label="Save item ID"
        dirty={dirty}
        busy={command.busy}
        notice={command.notice}
        disabled={archived}
      />
    </form>
  );
}

function WebsiteCard({ data }: { data: Detail }) {
  const listed = data.listing?.listed ?? false;
  return (
    <Card title="THS website">
      <dl className="grid grid-cols-2 gap-3 font-display text-sm">
        <Stat label="Listing" value={listed ? "On website" : "Hidden"} />
        <Stat label="Retail price" value={money(data.listing?.retailPrice)} />
      </dl>
      {!listed && data.listingBlocks.length > 0 ? (
        <div className="mt-4 rounded-md bg-surface p-3 font-display text-sm">
          <p className="font-medium text-ink">Hidden because</p>
          <ul className="mt-1.5 space-y-1 text-ink-secondary">
            {data.listingBlocks.map((b) => (
              <li key={b.block} className="flex gap-2">
                <span
                  aria-hidden="true"
                  className="mt-2 size-1 shrink-0 rounded-full bg-muted"
                />
                {b.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

function StockCard({ data }: { data: Detail }) {
  const { onHand, reserved, available } = data.stock;
  const threshold = data.product.lowStockThreshold;
  const low = threshold !== null && available <= threshold;
  return (
    <Card
      title="Stock"
      action={
        <Link
          href={`/inventory/${data.product._id}`}
          className={`${linkClass} font-display text-sm`}
        >
          Stock and history
        </Link>
      }
    >
      <dl className="grid grid-cols-3 gap-3 font-display text-sm">
        <Stat label="On hand" value={onHand} />
        <Stat label="Reserved" value={reserved} />
        <Stat label="Free" value={available} />
      </dl>
      {low ? (
        <p className="mt-3 rounded-md bg-warning-bg px-3 py-2 font-display text-sm text-warning-ink">
          Low stock. Free stock is at or below the threshold of {threshold}.
        </p>
      ) : null}
    </Card>
  );
}

function PhotoCard({
  product: p,
  archived,
}: {
  product: Product;
  archived: boolean;
}) {
  const command = useCommand();
  const [uploading, setUploading] = useState(false);
  const src = p.photoUrl || p.legacyImageUrl;
  const busy = archived || uploading || command.busy;

  async function upload(file: File) {
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      command.setNotice({
        tone: "error",
        text: "Choose a JPEG, PNG or WebP under 5 MB.",
      });
      return;
    }
    setUploading(true);
    try {
      const url = await command.run("product.photoUploadUrl", { skuId: p._id });
      if (!url.ok) return;
      const response = await fetch(url.result.url, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      const reply: unknown = await response.json();
      if (!response.ok || !isUploadReply(reply))
        throw new Error("Upload failed.");
      await command.run(
        "product.attachPhoto",
        { skuId: p._id, storageId: reply.storageId },
        (result) =>
          result.kind === "rejected" ? result.message : "Photo saved.",
      );
    } catch {
      command.setNotice({
        tone: "error",
        text: "Photo upload failed. Try again.",
      });
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card title="Photo">
      <div
        className={`relative grid place-items-center overflow-hidden rounded-md border border-border bg-surface ${src ? "aspect-square" : "h-32 border-dashed"}`}
      >
        {src ? (
          <Image
            unoptimized
            fill
            sizes="22rem"
            src={src}
            alt={p.title}
            className="object-contain p-4"
          />
        ) : (
          <p className="font-display text-sm text-muted">No photo yet</p>
        )}
        {uploading ? (
          <p
            role="status"
            className="absolute inset-x-3 bottom-3 rounded-sm bg-bg/90 px-2 py-1 text-center font-display text-xs text-ink-secondary"
          >
            Uploading photo…
          </p>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label
          className={`${secondaryButton} cursor-pointer has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary`}
        >
          {src ? "Replace photo" : "Upload photo"}
          <input
            type="file"
            className="sr-only"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
        </label>
        {src ? (
          <button
            type="button"
            className="h-10 rounded-md px-3 font-display text-sm text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-60"
            disabled={busy}
            onClick={() =>
              command.run(
                "product.removePhoto",
                { skuId: p._id },
                () => "Photo removed.",
              )
            }
          >
            Remove
          </button>
        ) : null}
      </div>
      <p className="mt-2 font-display text-xs text-muted">
        JPEG, PNG or WebP. Maximum 5 MB.
      </p>
      <CardNotice notice={command.notice} />
    </Card>
  );
}

function ArchiveCard({ skuId }: { skuId: Id<"skus"> }) {
  const command = useCommand();
  return (
    <div className="border-t border-border pt-5 font-display text-sm">
      <p className="text-ink-secondary">
        Archiving hides the product everywhere. Order history is kept, and you
        can restore it later.
      </p>
      <button
        type="button"
        className={`${secondaryButton} mt-3`}
        disabled={command.busy}
        onClick={() =>
          command.run(
            "product.archive",
            { skuId },
            () => "Archived and hidden. Order history is preserved.",
          )
        }
      >
        Archive product
      </button>
      <CardNotice notice={command.notice} />
    </div>
  );
}

function ArchivedBanner({ skuId }: { skuId: Id<"skus"> }) {
  const command = useCommand();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-warning-bg px-5 py-4 font-display text-sm text-warning-ink">
      <p>
        <span className="font-semibold">This product is archived.</span> It is
        hidden everywhere and cannot be edited. Restore it as a draft to make
        changes.
      </p>
      <div className="flex items-center gap-3">
        <CardNotice notice={command.notice} inline />
        <button
          type="button"
          className={secondaryButton}
          disabled={command.busy}
          onClick={() =>
            command.run(
              "product.restore",
              { skuId },
              () => "Restored as a draft.",
            )
          }
        >
          Restore product
        </button>
      </div>
    </div>
  );
}
