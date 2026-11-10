"use client";

import { useQuery } from "convex/react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useState, type ReactNode } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import type { FunctionReturnType } from "convex/server";
import {
  Empty,
  Field,
  inputClass,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
  textareaClass,
  type Notice,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

import { CategoryPicker, type CategoryOption } from "./category-picker";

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

const STATUS_BADGE: Record<Product["status"], { label: string; tone: string }> =
  {
    active: { label: "Active", tone: "bg-accent-subtle text-success-ink" },
    draft: { label: "Draft", tone: "bg-surface-raised text-ink-secondary" },
    archived: { label: "Archived", tone: "bg-warning-bg text-warning-ink" },
  };

export default function ProductDetailPage() {
  const { id } = useParams<{ id: Id<"skus"> }>();
  const data = useQuery(api.skus.productDetail, { skuId: id });
  const categories = useQuery(api.skus.categoryOptions, {});
  if (data === undefined) return <PageSkeleton />;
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
  const published = data.listing?.published ?? false;
  const status = STATUS_BADGE[p.status];
  return (
    <div className="space-y-6">
      <header>
        <Link
          href="/products"
          className="inline-flex items-center gap-1 font-display text-sm text-muted hover:text-primary"
        >
          <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
            <path
              d="M10 3.5L5.5 8l4.5 4.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Products
        </Link>
        <h1 className="mt-2 max-w-[40ch] font-display text-3xl font-semibold tracking-tight">
          {p.title}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 font-display text-sm">
          <span className="tabular-nums text-ink-secondary">SKU {p.sku}</span>
          <span className="text-border-strong" aria-hidden="true">
            ·
          </span>
          <Badge tone={status.tone}>{status.label}</Badge>
          <Badge
            tone={
              published
                ? "bg-primary-subtle text-primary"
                : "bg-surface-raised text-ink-secondary"
            }
          >
            {published ? "On THS website" : "Not on website"}
          </Badge>
        </div>
      </header>

      {archived ? <ArchivedBanner skuId={p._id} /> : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <DetailsPanel product={p} archived={archived} />
          <ListingPanel data={data} options={categories} archived={archived} />
          <QuickBooksPanel product={p} archived={archived} />
        </div>
        <aside className="space-y-6" aria-label="Product status">
          <WebsiteCard data={data} archived={archived} />
          <StockCard data={data} />
          <PhotoCard product={p} archived={archived} />
          {archived ? null : <ArchiveCard skuId={p._id} />}
        </aside>
      </div>
    </div>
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

function WebsiteCard({ data, archived }: { data: Detail; archived: boolean }) {
  const command = useCommand();
  const skuId = data.product._id;
  const published = data.listing?.published ?? false;
  const blocked = data.publishBlocks.length > 0;
  return (
    <Card title="THS website">
      <dl className="grid grid-cols-2 gap-3 font-display text-sm">
        <Stat label="Listing" value={published ? "Published" : "Hidden"} />
        <Stat label="Retail price" value={money(data.listing?.retailPrice)} />
      </dl>
      {!published && blocked ? (
        <div className="mt-4 rounded-md bg-surface p-3 font-display text-sm">
          <p className="font-medium text-ink">Before it can be published</p>
          <ul className="mt-1.5 space-y-1 text-ink-secondary">
            {data.publishBlocks.map((b) => (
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
      <div className="mt-4">
        {published ? (
          <button
            type="button"
            className={`${secondaryButton} w-full justify-center`}
            disabled={command.busy}
            onClick={() =>
              command.run(
                "product.unpublish",
                { skuId },
                () => "Hidden from the website. History is preserved.",
              )
            }
          >
            Remove from website
          </button>
        ) : (
          <button
            type="button"
            className={`${primaryButton} w-full justify-center disabled:cursor-not-allowed`}
            disabled={command.busy || archived || blocked}
            onClick={() =>
              command.run("product.publish", { skuId }, (r) =>
                r.kind === "blocked"
                  ? r.blocks.map((b) => b.message).join(" ")
                  : "Published on THS.",
              )
            }
          >
            Publish on THS
          </button>
        )}
      </div>
      <CardNotice notice={command.notice} />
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

function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-bg">
      <div className="px-5 pb-4 pt-5">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {description ? (
          <p className="mt-1 max-w-[65ch] font-display text-sm text-ink-secondary">
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function SaveBar({
  label,
  dirty,
  busy,
  notice,
  disabled,
}: {
  label: string;
  dirty: boolean;
  busy: boolean;
  notice: Notice;
  disabled: boolean;
}) {
  const status =
    notice?.tone === "error" ? (
      <p role="alert" className="font-medium text-danger">
        {notice.text}
      </p>
    ) : dirty ? (
      <p className="text-ink-secondary">Unsaved changes</p>
    ) : notice ? (
      <p role="status" className="text-success-ink">
        {notice.text}
      </p>
    ) : null;
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 rounded-b-lg border-t border-border bg-surface px-5 py-3 font-display text-sm">
      <div className="mr-auto min-w-0" aria-live="polite">
        {status}
      </div>
      {dirty ? (
        <button
          type="reset"
          disabled={busy}
          className="h-10 rounded-md px-3 font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink disabled:opacity-60"
        >
          Discard
        </button>
      ) : null}
      <button
        type="submit"
        className={`${primaryButton} disabled:cursor-not-allowed ${dirty ? "" : "disabled:bg-surface-raised disabled:text-muted disabled:opacity-100"}`}
        disabled={disabled || busy || !dirty}
      >
        {busy ? "Saving…" : label}
      </button>
    </div>
  );
}

function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-bg p-5">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function CardNotice({ notice, inline }: { notice: Notice; inline?: boolean }) {
  if (!notice) return null;
  return (
    <p
      role={notice.tone === "error" ? "alert" : "status"}
      className={[
        "font-display text-sm",
        inline ? "" : "mt-3",
        notice.tone === "error"
          ? "font-medium text-danger"
          : "text-success-ink",
      ].join(" ")}
    >
      {notice.text}
    </p>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink">
        {value}
      </dd>
    </div>
  );
}

function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-sm px-2 py-0.5 text-xs font-medium ${tone}`}
    >
      {children}
    </span>
  );
}

function Affixed({
  prefix,
  suffix,
  children,
}: {
  prefix?: string;
  suffix?: string;
  children: ReactNode;
}) {
  return (
    <span className="relative block">
      {prefix ? (
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
          {prefix}
        </span>
      ) : null}
      {children}
      {suffix ? (
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">
          {suffix}
        </span>
      ) : null}
    </span>
  );
}

function PageSkeleton() {
  return (
    <div
      className="animate-pulse space-y-6"
      aria-busy="true"
      aria-label="Loading product"
    >
      <div className="space-y-3">
        <div className="h-4 w-20 rounded-sm bg-surface-raised" />
        <div className="h-8 w-2/3 rounded-sm bg-surface-raised" />
        <div className="h-5 w-64 rounded-sm bg-surface-raised" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="h-[28rem] rounded-lg bg-surface" />
        <div className="h-64 rounded-lg bg-surface" />
      </div>
    </div>
  );
}
