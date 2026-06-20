import { defineField, defineType } from "sanity";

export const industrySegment = defineType({
  name: "industrySegment",
  title: "Industry segment",
  type: "object",
  fields: [
    defineField({
      name: "title",
      type: "string",
      title: "Title",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "iconKey",
      type: "string",
      title: "Icon",
      options: {
        list: [
          { title: "Surgery center", value: "surgery" },
          { title: "Home healthcare", value: "home" },
          { title: "Urgent care", value: "urgent" },
          { title: "Medical group", value: "medical-group" },
          { title: "Nursing home", value: "nursing" },
          { title: "Hospice", value: "hospice" },
        ],
      },
      validation: (rule) => rule.required(),
    }),
  ],
  preview: {
    select: { title: "title", iconKey: "iconKey" },
    prepare({ title, iconKey }) {
      return { title, subtitle: iconKey };
    },
  },
});
