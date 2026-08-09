import type { Field, GlobalConfig } from "payload";

import { anyone, authenticated } from "../collections/access";

const testimonialFields: Field[] = [
  { name: "quote", type: "textarea", required: true, admin: { rows: 4 } },
  { name: "author", type: "text", required: true },
  { name: "role", type: "text", label: "Role / title" },
  { name: "organization", type: "text" },
];

const promoFields: Field[] = [
  {
    name: "enabled",
    type: "checkbox",
    label: "Show promo",
    defaultValue: true,
  },
  { name: "eyebrow", type: "text" },
  { name: "headline", type: "text", required: true },
  { name: "description", type: "textarea", admin: { rows: 2 } },
  {
    name: "ctaLabel",
    type: "text",
    label: "CTA label",
    defaultValue: "Shop now",
  },
  { name: "ctaHref", type: "text", label: "CTA link" },
  {
    name: "emphasis",
    type: "select",
    label: "Emphasis",
    defaultValue: "standard",
    options: [
      { label: "Standard", value: "standard" },
      { label: "Featured", value: "featured" },
    ],
  },
  {
    name: "product",
    type: "relationship",
    relationTo: "products",
    label: "Featured product",
  },
  {
    name: "image",
    type: "upload",
    relationTo: "media",
    label: "Promo image",
  },
];

export const Homepage: GlobalConfig = {
  slug: "homepage",
  dbName: "payload_homepage",
  label: "Homepage",
  admin: {
    group: "Content",
  },
  access: {
    read: anyone,
    update: authenticated,
  },
  fields: [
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
    {
      name: "announcement",
      type: "group",
      label: "Announcement bar",
      admin: {
        description:
          "Site-wide promo strip above the header. Use for flash sales, shipping notices, or seasonal campaigns.",
      },
      fields: [
        {
          name: "enabled",
          type: "checkbox",
          label: "Show announcement",
          defaultValue: false,
        },
        {
          name: "text",
          type: "text",
          label: "Announcement text",
          admin: {
            description: "Keep it short — one line works best.",
          },
        },
        {
          name: "ctaLabel",
          type: "text",
          label: "CTA label",
          defaultValue: "Shop now",
        },
        { name: "ctaHref", type: "text", label: "CTA link" },
        {
          name: "dismissible",
          type: "checkbox",
          label: "Allow dismiss",
          defaultValue: true,
        },
      ],
    },
    {
      name: "heroHeadline",
      type: "text",
      label: "Hero headline",
      defaultValue: "Medical supplies for clinics & care facilities",
    },
    {
      name: "heroDescription",
      type: "textarea",
      label: "Hero description",
      admin: { rows: 3 },
    },
    {
      name: "heroPromo",
      type: "group",
      label: "Hero promo",
      fields: promoFields,
    },
    {
      name: "practiceNavHeadline",
      type: "text",
      label: "Practice navigation headline",
      defaultValue: "Shop by practice",
    },
    {
      name: "industrySegments",
      type: "array",
      label: "Quick links",
      admin: {
        description:
          "Optional override links under practice navigation. Leave empty to use live practice solution pages.",
      },
      fields: [
        { name: "title", type: "text", required: true },
        {
          name: "iconKey",
          type: "select",
          label: "Icon",
          required: true,
          options: [
            { label: "Surgery center", value: "surgery" },
            { label: "Home healthcare", value: "home" },
            { label: "Urgent care", value: "urgent" },
            { label: "Medical group", value: "medical-group" },
            { label: "Nursing home", value: "nursing" },
            { label: "Hospice", value: "hospice" },
          ],
        },
        {
          name: "href",
          type: "text",
          label: "Link",
          admin: {
            description: "Internal path (e.g. /urgent-care-solutions) or URL.",
          },
        },
      ],
    },
    {
      name: "promotionsHeadline",
      type: "text",
      label: "Promotions section headline",
      defaultValue: "Current promotions",
    },
    {
      name: "promotions",
      type: "array",
      label: "Promotions",
      admin: {
        description:
          "Additional promo cards below the hero. Featured items span more width.",
      },
      maxRows: 4,
      fields: promoFields,
    },
    {
      name: "trustHeadline",
      type: "text",
      label: "Trust section headline",
      defaultValue: "Why partner with Total Health Supply?",
    },
    {
      name: "trustImage",
      type: "upload",
      relationTo: "media",
      label: "Trust section image",
    },
    {
      name: "trustStats",
      type: "array",
      label: "Trust stats",
      fields: [
        { name: "value", type: "text", required: true },
        { name: "label", type: "text", required: true },
        {
          name: "useLiveProductCount",
          type: "checkbox",
          label: "Use live product count",
          defaultValue: false,
        },
        {
          name: "useLiveBrandCount",
          type: "checkbox",
          label: "Use live brand count",
          defaultValue: false,
        },
      ],
    },
    {
      name: "bestSellers",
      type: "relationship",
      relationTo: "products",
      hasMany: true,
      label: "Best sellers",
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
      name: "partnersHeadline",
      type: "text",
      label: "Partners headline",
      defaultValue: "Trusted by care teams nationwide",
    },
    {
      name: "partners",
      type: "array",
      label: "Partner logos",
      fields: [
        { name: "name", type: "text", label: "Partner name", required: true },
        { name: "logo", type: "upload", relationTo: "media" },
        { name: "url", type: "text", label: "Website" },
      ],
    },
  ],
};
