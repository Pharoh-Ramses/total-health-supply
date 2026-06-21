import type { Field, GlobalConfig } from "payload";

import { anyone, authenticated } from "../collections/access";

const testimonialFields: Field[] = [
  { name: "quote", type: "textarea", required: true, admin: { rows: 4 } },
  { name: "author", type: "text", required: true },
  { name: "role", type: "text", label: "Role / title" },
  { name: "organization", type: "text" },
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
      name: "heroHeadline",
      type: "text",
      label: "Hero headline",
      defaultValue: "Find the right supply, right now",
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
      fields: [
        {
          name: "enabled",
          type: "checkbox",
          label: "Show promo",
          defaultValue: true,
        },
        { name: "eyebrow", type: "text" },
        { name: "headline", type: "text", required: true },
        { name: "description", type: "textarea", admin: { rows: 2 } },
        { name: "ctaLabel", type: "text", label: "CTA label", defaultValue: "Shop now" },
        { name: "ctaHref", type: "text", label: "CTA link" },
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
      ],
    },
    {
      name: "industrySegments",
      type: "array",
      label: "Industry segments",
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
      ],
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
