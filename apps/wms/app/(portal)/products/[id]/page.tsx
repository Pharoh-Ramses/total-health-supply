"use client";

import { useQuery } from "convex/react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import {
  Empty,
  Field,
  NoticeLine,
  PageHeader,
  Section,
  inputClass,
  linkClass,
  primaryButton,
  secondaryButton,
  textareaClass,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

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
  const command = useCommand();
  const [uploading, setUploading] = useState(false);
  if (data === undefined) return <Empty>Loading product…</Empty>;
  if (!data) return <Empty>Product not found.</Empty>;
  const p = data.product;
  const archived = p.status === "archived";
  return (
    <div className="space-y-8">
      <PageHeader
        title={p.title}
        actions={
          <Link className={secondaryButton} href={`/inventory/${p._id}`}>
            Stock and history
          </Link>
        }
      >
        {p.sku} ·{" "}
        {data.listing?.published ? "Published on THS" : "Hidden from website"} ·{" "}
        {data.stock.available} free
      </PageHeader>
      <NoticeLine notice={command.notice} />
      <Section title="Product details">
        <p className="text-sm text-muted">
          Website address stays /products/{p.slug} when the name changes.
        </p>
        <form
          key={p._id + p.title + p.status}
          className="grid gap-4 sm:grid-cols-2"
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
            await command.run(
              "product.edit",
              {
                skuId: p._id,
                changes: {
                  title: String(f.get("title")),
                  description: String(f.get("description")) || null,
                  brand: String(f.get("brand")) || null,
                  distributionClass,
                  status,
                  weightOz:
                    f.get("weightOz") === "" ? null : Number(f.get("weightOz")),
                  lowStockThreshold:
                    f.get("threshold") === ""
                      ? null
                      : Number(f.get("threshold")),
                },
              },
              () => "Product details saved.",
            );
          }}
        >
          <Field label="Name">
            <input
              className={inputClass}
              name="title"
              defaultValue={p.title}
              required
              disabled={archived}
            />
          </Field>
          <Field label="Brand">
            <input
              className={inputClass}
              name="brand"
              defaultValue={p.brand ?? ""}
              disabled={archived}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description">
              <textarea
                className={textareaClass}
                name="description"
                defaultValue={p.description ?? ""}
                disabled={archived}
              />
            </Field>
          </div>
          <Field label="Distribution">
            <select
              className={inputClass}
              name="distributionClass"
              defaultValue={p.distributionClass}
              disabled={archived}
            >
              <option value="unclassified">Unclassified</option>
              <option value="otc">OTC</option>
              <option value="provider_only">Provider only</option>
            </select>
          </Field>
          <Field label="Status">
            <select
              className={inputClass}
              name="status"
              defaultValue={archived ? "draft" : p.status}
              disabled={archived}
            >
              <option value="draft">Draft</option>
              <option value="active">Active</option>
            </select>
          </Field>
          <Field
            label="Unit weight in ounces"
            hint="Required before an order can be sent to ShipStation."
          >
            <input
              className={inputClass}
              name="weightOz"
              type="number"
              min="0.01"
              step="any"
              defaultValue={p.weightOz ?? ""}
              disabled={archived}
            />
          </Field>
          <Field label="Low stock threshold">
            <input
              className={inputClass}
              name="threshold"
              type="number"
              min="0"
              step="1"
              defaultValue={p.lowStockThreshold ?? ""}
              disabled={archived}
            />
          </Field>
          <div className="sm:col-span-2">
            <button
              className={primaryButton}
              disabled={archived || command.busy}
            >
              Save details
            </button>
          </div>
        </form>
      </Section>
      <Section title="QuickBooks item mapping">
        <p className="text-sm text-ink-secondary">
          The item ID belongs to one connected company and environment.
          Reconfirm it after changing the QuickBooks connection. Editing product
          descriptions never changes this link.
        </p>
        <form
          className="space-y-3"
          key={p.qboItemId ?? "no-link"}
          onSubmit={async (event) => {
            event.preventDefault();
            const f = new FormData(event.currentTarget);
            await command.run(
              "product.edit",
              {
                skuId: p._id,
                changes: { qboItemId: String(f.get("qboItemId")) || null },
              },
              () => "Item mapping saved for the current QuickBooks connection.",
            );
          }}
        >
          <Field label="QuickBooks item ID">
            <input
              className={inputClass}
              name="qboItemId"
              defaultValue={p.qboItemId ?? ""}
              disabled={archived}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" required disabled={archived} />I verified
            this ID in the currently connected QuickBooks company.
          </label>
          <button
            className={secondaryButton}
            disabled={command.busy || archived}
          >
            Save item mapping
          </button>
        </form>
      </Section>
      <Section title="Primary photo">
        {(p.photoUrl || p.legacyImageUrl) && (
          <Image
            unoptimized
            width={160}
            height={160}
            src={p.photoUrl || p.legacyImageUrl || ""}
            alt={p.title}
            className="h-40 w-40 rounded-md object-contain bg-surface"
          />
        )}
        <Field label="Upload photo" hint="JPEG, PNG or WebP. Maximum 5 MB.">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={archived || uploading || command.busy}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (
                !["image/jpeg", "image/png", "image/webp"].includes(
                  file.type,
                ) ||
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
                const url = await command.run("product.photoUploadUrl", {
                  skuId: p._id,
                });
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
                    result.kind === "rejected"
                      ? result.message
                      : "Photo saved.",
                );
              } catch {
                command.setNotice({
                  tone: "error",
                  text: "Photo upload failed. Try again.",
                });
              } finally {
                setUploading(false);
              }
            }}
          />
        </Field>
        {uploading && <p role="status">Uploading photo…</p>}
        {(p.photoUrl || p.legacyImageUrl) && (
          <button
            className={secondaryButton}
            disabled={command.busy || archived}
            onClick={() =>
              command.run(
                "product.removePhoto",
                { skuId: p._id },
                () => "Photo removed.",
              )
            }
          >
            Remove photo
          </button>
        )}
      </Section>
      <Section title="Website listing">
        <form
          key={
            p._id +
            String(data.listing?.retailPrice) +
            data.categories.map((c) => c.slug).join()
          }
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const f = new FormData(event.currentTarget);
            await command.run(
              "product.setListing",
              {
                skuId: p._id,
                retailPrice: Number(f.get("price")),
                categorySlugs: f.getAll("category").map(String),
              },
              () => "Price and categories saved.",
            );
          }}
        >
          <Field label="Retail price in USD">
            <input
              name="price"
              className={inputClass}
              type="number"
              min="0"
              step="0.01"
              defaultValue={data.listing?.retailPrice ?? ""}
              required
              disabled={archived}
            />
          </Field>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="mb-2 text-sm">Categories</legend>
            {categories?.map((c) => (
              <label key={c.slug} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="category"
                  value={c.slug}
                  defaultChecked={data.categories.some(
                    (current) => current.slug === c.slug,
                  )}
                  disabled={archived}
                />
                {c.title}
              </label>
            ))}
          </fieldset>
          <button
            className={secondaryButton}
            disabled={command.busy || archived}
          >
            Save listing
          </button>
        </form>
        {data.publishBlocks.length > 0 && !data.listing?.published && (
          <ul className="list-disc pl-5 text-sm text-ink-secondary">
            {data.publishBlocks.map((b) => (
              <li key={b.block}>{b.message}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-3">
          {data.listing?.published ? (
            <button
              className={secondaryButton}
              disabled={command.busy}
              onClick={() =>
                command.run(
                  "product.unpublish",
                  { skuId: p._id },
                  () => "Hidden from the website. History is preserved.",
                )
              }
            >
              Remove from website
            </button>
          ) : (
            <button
              className={primaryButton}
              disabled={
                command.busy || archived || data.publishBlocks.length > 0
              }
              onClick={() =>
                command.run("product.publish", { skuId: p._id }, (r) =>
                  r.kind === "blocked"
                    ? r.blocks.map((b) => b.message).join(" ")
                    : "Published on THS.",
                )
              }
            >
              Publish on THS
            </button>
          )}
          {archived ? (
            <button
              className={secondaryButton}
              disabled={command.busy}
              onClick={() =>
                command.run(
                  "product.restore",
                  { skuId: p._id },
                  () => "Restored as a draft.",
                )
              }
            >
              Restore product
            </button>
          ) : (
            <button
              className={secondaryButton}
              disabled={command.busy}
              onClick={() =>
                command.run(
                  "product.archive",
                  { skuId: p._id },
                  () => "Archived and hidden. Order history is preserved.",
                )
              }
            >
              Archive product
            </button>
          )}
        </div>
        <Link href="/products" className={linkClass}>
          Back to products
        </Link>
      </Section>
    </div>
  );
}
