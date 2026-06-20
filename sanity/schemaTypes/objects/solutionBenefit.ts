import { defineField, defineType } from "sanity";

export const solutionBenefit = defineType({
  name: "solutionBenefit",
  title: "Solution benefit",
  type: "object",
  fields: [
    defineField({
      name: "title",
      type: "string",
      title: "Title",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "description",
      type: "text",
      title: "Description",
      rows: 3,
      validation: (rule) => rule.required(),
    }),
  ],
  preview: {
    select: { title: "title", description: "description" },
    prepare({ title, description }) {
      return { title, subtitle: description?.slice(0, 80) };
    },
  },
});
