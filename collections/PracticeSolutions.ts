import type { CollectionConfig, Field } from "payload";

import { anyone, authenticated } from "./access";

const testimonialFields: Field[] = [
  { name: "quote", type: "textarea", required: true, admin: { rows: 4 } },
  { name: "author", type: "text", required: true },
  { name: "role", type: "text", label: "Role / title" },
  { name: "organization", type: "text" },
];

export const PracticeSolutions: CollectionConfig = {
  slug: "practice-solutions",
  dbName: "payload_practice_solutions",
  labels: {
    singular: "Practice solution page",
    plural: "Practice solution pages",
  },
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "slug", "sortOrder"],
    group: "Content",
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: "title",
      type: "text",
      label: "Page title",
      required: true,
    },
    { name: "slug", type: "text", required: true, unique: true, index: true },
    { name: "eyebrow", type: "text" },
    { name: "headline", type: "text", required: true },
    {
      name: "description",
      type: "textarea",
      label: "Intro description",
      admin: { rows: 4 },
    },
    {
      name: "heroImage",
      type: "upload",
      relationTo: "media",
      label: "Hero image",
    },
    {
      name: "benefitsHeadline",
      type: "text",
      label: "Benefits section headline",
      defaultValue: "Key benefits",
    },
    {
      name: "benefits",
      type: "array",
      label: "Key benefits",
      fields: [
        { name: "title", type: "text", required: true },
        {
          name: "description",
          type: "textarea",
          required: true,
          admin: { rows: 3 },
        },
      ],
      maxRows: 4,
    },
    {
      name: "productsHeadline",
      type: "text",
      label: "Products section headline",
      defaultValue: "Our products",
    },
    {
      name: "productCollections",
      type: "array",
      label: "Product collections",
      fields: [
        { name: "key", type: "text", label: "Stable key" },
        { name: "title", type: "text", label: "Filter label", required: true },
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
          label: "Featured products",
        },
      ],
    },
    {
      name: "featuredProducts",
      type: "relationship",
      relationTo: "products",
      hasMany: true,
      label: "Featured products",
    },
    {
      name: "testimonialsHeadline",
      type: "text",
      label: "Testimonials headline",
      defaultValue: "What our healthcare partners say",
    },
    {
      name: "testimonials",
      type: "array",
      fields: testimonialFields,
      maxRows: 4,
    },
    {
      name: "seo",
      type: "group",
      label: "SEO",
      fields: [
        { name: "metaTitle", type: "text", label: "Meta title" },
        {
          name: "metaDescription",
          type: "textarea",
          label: "Meta description",
          admin: { rows: 3 },
        },
        { name: "focusKeyword", type: "text", label: "Focus keyword" },
      ],
    },
    { name: "legacyPermalink", type: "text", label: "Legacy permalink" },
    {
      name: "sortOrder",
      type: "number",
      label: "Nav sort order",
      defaultValue: 0,
      index: true,
    },
  ],
};
