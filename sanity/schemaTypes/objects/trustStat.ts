import { defineField, defineType } from "sanity";

export const trustStat = defineType({
  name: "trustStat",
  title: "Trust stat",
  type: "object",
  fields: [
    defineField({
      name: "value",
      type: "string",
      title: "Value",
      description: 'Display value (e.g. "68,000+" or use {productCount}).',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "label",
      type: "string",
      title: "Label",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "useLiveProductCount",
      type: "boolean",
      title: "Use live product count",
      description: "Replace value with the current published product count.",
      initialValue: false,
    }),
    defineField({
      name: "useLiveBrandCount",
      type: "boolean",
      title: "Use live brand count",
      description: "Replace value with the current brand count.",
      initialValue: false,
    }),
  ],
  preview: {
    select: { value: "value", label: "label" },
    prepare({ value, label }) {
      return { title: value, subtitle: label };
    },
  },
});
