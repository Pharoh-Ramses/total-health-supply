import { defineField, defineType } from "sanity";
import { StackCompactIcon } from "@sanity/icons";

export const productVariation = defineType({
  name: "productVariation",
  title: "Product variation",
  type: "object",
  icon: StackCompactIcon,
  fields: [
    defineField({
      name: "wooCommerceId",
      type: "number",
      title: "WooCommerce variation ID",
    }),
    defineField({ name: "sku", type: "string", title: "SKU" }),
    defineField({ name: "name", type: "string", title: "Name" }),
    defineField({
      name: "descriptionHtml",
      type: "text",
      title: "Description",
      description: "Per-SKU description imported from WooCommerce.",
    }),
    defineField({
      name: "attributes",
      type: "array",
      title: "Attributes",
      of: [
        {
          type: "object",
          fields: [
            defineField({ name: "name", type: "string", title: "Name" }),
            defineField({ name: "option", type: "string", title: "Option" }),
          ],
        },
      ],
    }),
    defineField({
      name: "price",
      type: "number",
      title: "Price",
      description: "Current selling price in USD.",
    }),
    defineField({
      name: "regularPrice",
      type: "number",
      title: "Regular price",
    }),
    defineField({ name: "salePrice", type: "number", title: "Sale price" }),
    defineField({
      name: "onSale",
      type: "boolean",
      title: "On sale",
      initialValue: false,
    }),
    defineField({
      name: "stockStatus",
      type: "string",
      title: "Stock status",
      options: {
        list: [
          { title: "In stock", value: "instock" },
          { title: "Out of stock", value: "outofstock" },
          { title: "On backorder", value: "onbackorder" },
        ],
      },
    }),
    defineField({
      name: "manageStock",
      type: "boolean",
      title: "Manage stock",
      initialValue: false,
    }),
    defineField({
      name: "stockQuantity",
      type: "number",
      title: "Stock quantity",
    }),
    defineField({
      name: "image",
      type: "wooImage",
      title: "Variation image",
    }),
    defineField({
      name: "legacyPermalink",
      type: "url",
      title: "Legacy permalink",
      description: "Original WooCommerce URL for this variation (redirects).",
    }),
  ],
  preview: {
    select: {
      title: "name",
      subtitle: "sku",
      price: "price",
    },
    prepare({ title, subtitle, price }) {
      return {
        title: title || "Variation",
        subtitle: [subtitle, price != null ? `$${price}` : null]
          .filter(Boolean)
          .join(" · "),
      };
    },
  },
});
