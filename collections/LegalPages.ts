import type { CollectionConfig } from "payload";

import { anyone, authenticated } from "./access";

export const LegalPages: CollectionConfig = {
  slug: "legal-pages",
  dbName: "payload_legal_pages",
  labels: {
    singular: "Legal page",
    plural: "Legal pages",
  },
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "slug"],
    group: "Content",
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: "title", type: "text", required: true },
    { name: "slug", type: "text", required: true, unique: true, index: true },
    {
      name: "bodyHtml",
      type: "textarea",
      label: "Body HTML",
      admin: { rows: 20 },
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
  ],
};
