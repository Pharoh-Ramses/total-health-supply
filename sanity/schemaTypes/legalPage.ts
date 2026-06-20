import { defineField, defineType } from "sanity";
import { DocumentTextIcon } from "@sanity/icons";

export const legalPage = defineType({
  name: "legalPage",
  title: "Legal page",
  type: "document",
  icon: DocumentTextIcon,
  fields: [
    defineField({
      name: "title",
      type: "string",
      title: "Title",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "slug",
      type: "slug",
      title: "Slug",
      options: { source: "title", maxLength: 96 },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "bodyHtml",
      type: "text",
      title: "Body",
      description: "HTML content displayed on the page.",
      rows: 20,
    }),
    defineField({
      name: "seo",
      type: "seo",
      title: "SEO",
    }),
  ],
  preview: {
    select: { title: "title", slug: "slug.current" },
    prepare({ title, slug }) {
      return {
        title: title ?? "Legal page",
        subtitle: slug ? `/${slug}` : undefined,
      };
    },
  },
});
