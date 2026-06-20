import type { GlobalConfig } from "payload";

import { testimonialFields } from "../fields/shared";

export const Homepage: GlobalConfig = {
  slug: "homepage",
  label: "Homepage",
  fields: [
    {
      name: "heroHeadline",
      type: "text",
      defaultValue: "Find the right supply, right now",
    },
    {
      name: "heroDescription",
      type: "textarea",
    },
    {
      name: "heroPromo",
      type: "group",
      fields: [
        { name: "enabled", type: "checkbox", defaultValue: true },
        { name: "eyebrow", type: "text" },
        { name: "headline", type: "text", required: true },
        { name: "description", type: "textarea" },
        { name: "ctaLabel", type: "text", defaultValue: "Shop now" },
        { name: "ctaHref", type: "text" },
        {
          name: "product",
          type: "relationship",
          relationTo: "products",
        },
        {
          name: "image",
          type: "upload",
          relationTo: "media",
        },
      ],
    },
    {
      name: "industrySegments",
      type: "array",
      fields: [
        { name: "title", type: "text", required: true },
        {
          name: "iconKey",
          type: "select",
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
      defaultValue: "Why partner with Total Health Supply?",
    },
    {
      name: "trustImage",
      type: "upload",
      relationTo: "media",
    },
    {
      name: "trustStats",
      type: "array",
      fields: [
        { name: "value", type: "text", required: true },
        { name: "label", type: "text", required: true },
        { name: "useLiveProductCount", type: "checkbox", defaultValue: false },
        { name: "useLiveBrandCount", type: "checkbox", defaultValue: false },
      ],
    },
    {
      name: "bestSellers",
      type: "relationship",
      relationTo: "products",
      hasMany: true,
      maxRows: 8,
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
      name: "partnersHeadline",
      type: "text",
      defaultValue: "Trusted by care teams nationwide",
    },
    {
      name: "partners",
      type: "array",
      fields: [
        { name: "name", type: "text", required: true },
        {
          name: "logo",
          type: "upload",
          relationTo: "media",
        },
        { name: "url", type: "text" },
      ],
    },
  ],
};
