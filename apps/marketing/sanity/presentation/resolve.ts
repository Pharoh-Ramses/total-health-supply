import { defineLocations, type PresentationPluginOptions } from "sanity/presentation";

export const resolve: PresentationPluginOptions["resolve"] = {
  locations: {
    homePage: defineLocations({
      select: { title: "title" },
      resolve: (doc) => ({
        locations: [{ title: doc?.title || "Home", href: "/" }],
      }),
    }),
    practicePage: defineLocations({
      select: { title: "title", slug: "slug.current" },
      resolve: (doc) => ({
        locations: [
          {
            title: doc?.title || "Practice",
            href: doc?.slug ? `/${doc.slug}` : "/",
          },
        ],
      }),
    }),
    landingPage: defineLocations({
      select: { title: "title", slug: "slug.current" },
      resolve: (doc) => ({
        locations: [
          {
            title: doc?.title || "Landing page",
            href: doc?.slug ? `/${doc.slug}` : "/",
          },
        ],
      }),
    }),
    policyPage: defineLocations({
      select: { title: "title", slug: "slug.current" },
      resolve: (doc) => ({
        locations: [
          {
            title: doc?.title || "Policy",
            href: doc?.slug ? `/${doc.slug}` : "/",
          },
        ],
      }),
    }),
  },
};
