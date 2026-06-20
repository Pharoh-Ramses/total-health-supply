import type { CollectionConfig } from "payload";

export const ProductCategories: CollectionConfig = {
  slug: "product-categories",
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "slug", "wooCommerceId"],
  },
  fields: [
    {
      name: "wooCommerceId",
      type: "number",
      required: true,
      unique: true,
      index: true,
    },
    {
      name: "title",
      type: "text",
      required: true,
    },
    {
      name: "slug",
      type: "text",
      required: true,
      unique: true,
      index: true,
    },
    {
      name: "parent",
      type: "relationship",
      relationTo: "product-categories",
    },
    {
      name: "description",
      type: "textarea",
    },
  ],
};
