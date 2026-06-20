import { defineField, defineType } from "sanity";

export const heroPromo = defineType({
  name: "heroPromo",
  title: "Hero promo",
  type: "object",
  fields: [
    defineField({
      name: "enabled",
      type: "boolean",
      title: "Show promo",
      initialValue: true,
    }),
    defineField({
      name: "eyebrow",
      type: "string",
      title: "Eyebrow",
      description: "Short label above the headline (e.g. Limited time).",
    }),
    defineField({
      name: "headline",
      type: "string",
      title: "Headline",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "description",
      type: "text",
      title: "Description",
      rows: 2,
    }),
    defineField({
      name: "ctaLabel",
      type: "string",
      title: "CTA label",
      initialValue: "Shop now",
    }),
    defineField({
      name: "ctaHref",
      type: "string",
      title: "CTA link",
      description: "Relative path (e.g. /products/gloves) or full URL.",
    }),
    defineField({
      name: "product",
      type: "reference",
      title: "Featured product",
      to: [{ type: "product" }],
    }),
    defineField({
      name: "image",
      type: "image",
      title: "Promo image",
      options: { hotspot: true },
    }),
  ],
});
