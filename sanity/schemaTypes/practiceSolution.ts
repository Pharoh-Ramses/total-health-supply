import { defineArrayMember, defineField, defineType } from "sanity";
import { DocumentsIcon } from "@sanity/icons";

export const practiceSolution = defineType({
  name: "practiceSolution",
  title: "Practice solution page",
  type: "document",
  icon: DocumentsIcon,
  groups: [
    { name: "content", title: "Content", default: true },
    { name: "products", title: "Products" },
    { name: "social", title: "Social proof" },
    { name: "seo", title: "SEO" },
    { name: "migration", title: "Migration" },
  ],
  fields: [
    defineField({
      name: "title",
      type: "string",
      title: "Page title",
      description: "Nav label, e.g. MedSPA Solutions",
      group: "content",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "slug",
      type: "slug",
      title: "Slug",
      group: "content",
      options: { source: "title", maxLength: 96 },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "eyebrow",
      type: "string",
      title: "Eyebrow",
      group: "content",
      description: 'Short label above the headline, e.g. "Medical SPA Solutions".',
    }),
    defineField({
      name: "headline",
      type: "string",
      title: "Headline",
      group: "content",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "description",
      type: "text",
      title: "Intro description",
      group: "content",
      rows: 4,
    }),
    defineField({
      name: "heroImage",
      type: "image",
      title: "Hero image",
      group: "content",
      options: { hotspot: true },
    }),
    defineField({
      name: "benefitsHeadline",
      type: "string",
      title: "Benefits section headline",
      group: "content",
      initialValue: "Key benefits",
    }),
    defineField({
      name: "benefits",
      type: "array",
      title: "Key benefits",
      group: "content",
      of: [defineArrayMember({ type: "solutionBenefit" })],
      validation: (rule) => rule.max(4),
    }),
    defineField({
      name: "productsHeadline",
      type: "string",
      title: "Products section headline",
      group: "products",
      initialValue: "Our products",
    }),
    defineField({
      name: "productCollections",
      type: "array",
      title: "Product collections",
      group: "products",
      of: [defineArrayMember({ type: "solutionProductCollection" })],
    }),
    defineField({
      name: "featuredProducts",
      type: "array",
      title: "Featured products",
      group: "products",
      description:
        "Products shown on the page. If empty, products are pulled from linked collections.",
      of: [
        defineArrayMember({
          type: "reference",
          to: [{ type: "product" }],
        }),
      ],
    }),
    defineField({
      name: "testimonialsHeadline",
      type: "string",
      title: "Testimonials headline",
      group: "social",
      initialValue: "What our healthcare partners say",
    }),
    defineField({
      name: "testimonials",
      type: "array",
      title: "Testimonials",
      group: "social",
      of: [defineArrayMember({ type: "testimonial" })],
      validation: (rule) => rule.max(4),
    }),
    defineField({
      name: "seo",
      type: "seo",
      title: "SEO",
      group: "seo",
    }),
    defineField({
      name: "legacyPermalink",
      type: "url",
      title: "Legacy permalink",
      group: "migration",
      description: "Original WordPress URL for redirects.",
    }),
    defineField({
      name: "sortOrder",
      type: "number",
      title: "Nav sort order",
      group: "content",
      initialValue: 0,
    }),
  ],
  orderings: [
    {
      title: "Nav order",
      name: "sortOrderAsc",
      by: [{ field: "sortOrder", direction: "asc" }],
    },
  ],
  preview: {
    select: {
      title: "title",
      subtitle: "slug.current",
      media: "heroImage",
    },
  },
});
