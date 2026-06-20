import { defineArrayMember, defineField, defineType } from "sanity";
import { HomeIcon } from "@sanity/icons";

export const homepage = defineType({
  name: "homepage",
  title: "Homepage",
  type: "document",
  icon: HomeIcon,
  fields: [
    defineField({
      name: "heroHeadline",
      type: "string",
      title: "Hero headline",
      initialValue: "Find the right supply, right now",
    }),
    defineField({
      name: "heroDescription",
      type: "text",
      title: "Hero description",
      rows: 3,
    }),
    defineField({
      name: "heroPromo",
      type: "heroPromo",
      title: "Hero promo",
    }),
    defineField({
      name: "industrySegments",
      type: "array",
      title: "Industry segments",
      of: [defineArrayMember({ type: "industrySegment" })],
    }),
    defineField({
      name: "trustHeadline",
      type: "string",
      title: "Trust section headline",
      initialValue: "Why partner with Total Health Supply?",
    }),
    defineField({
      name: "trustImage",
      type: "image",
      title: "Trust section image",
      options: { hotspot: true },
    }),
    defineField({
      name: "trustStats",
      type: "array",
      title: "Trust stats",
      of: [defineArrayMember({ type: "trustStat" })],
    }),
    defineField({
      name: "bestSellers",
      type: "array",
      title: "Best sellers",
      of: [
        defineArrayMember({
          type: "reference",
          to: [{ type: "product" }],
        }),
      ],
      validation: (rule) => rule.max(8),
    }),
    defineField({
      name: "testimonialsHeadline",
      type: "string",
      title: "Testimonials headline",
      initialValue: "What our healthcare partners say",
    }),
    defineField({
      name: "testimonials",
      type: "array",
      title: "Testimonials",
      of: [defineArrayMember({ type: "testimonial" })],
      validation: (rule) => rule.max(4),
    }),
    defineField({
      name: "partnersHeadline",
      type: "string",
      title: "Partners headline",
      initialValue: "Trusted by care teams nationwide",
    }),
    defineField({
      name: "partners",
      type: "array",
      title: "Partner logos",
      of: [defineArrayMember({ type: "partnerLogo" })],
    }),
  ],
  preview: {
    prepare() {
      return { title: "Homepage" };
    },
  },
});
