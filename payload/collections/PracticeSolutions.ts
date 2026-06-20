import type { CollectionConfig } from "payload";

import { seoFields, testimonialFields } from "../fields/shared";

export const PracticeSolutions: CollectionConfig = {
  slug: "practice-solutions",
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "slug", "sortOrder"],
  },
  fields: [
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
      name: "eyebrow",
      type: "text",
    },
    {
      name: "headline",
      type: "text",
      required: true,
    },
    {
      name: "description",
      type: "textarea",
    },
    {
      name: "heroImage",
      type: "upload",
      relationTo: "media",
    },
    {
      name: "benefitsHeadline",
      type: "text",
      defaultValue: "Key benefits",
    },
    {
      name: "benefits",
      type: "array",
      maxRows: 4,
      fields: [
        { name: "title", type: "text", required: true },
        { name: "description", type: "textarea" },
      ],
    },
    {
      name: "productsHeadline",
      type: "text",
      defaultValue: "Our products",
    },
    {
      name: "productCollections",
      type: "array",
      fields: [
        { name: "title", type: "text", required: true },
        {
          name: "category",
          type: "relationship",
          relationTo: "product-categories",
        },
        {
          name: "products",
          type: "relationship",
          relationTo: "products",
          hasMany: true,
        },
      ],
    },
    {
      name: "featuredProducts",
      type: "relationship",
      relationTo: "products",
      hasMany: true,
    },
    {
      name: "testimonialsHeadline",
      type: "text",
      defaultValue: "What our healthcare partners say",
    },
    {
      name: "testimonials",
      type: "array",
      maxRows: 4,
      fields: testimonialFields,
    },
    {
      name: "seo",
      type: "group",
      fields: seoFields,
    },
    {
      name: "legacyPermalink",
      type: "text",
    },
    {
      name: "sortOrder",
      type: "number",
      defaultValue: 0,
      admin: { position: "sidebar" },
    },
  ],
};
