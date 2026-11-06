"use client";

import { defineConfig } from "sanity";
import { presentationTool } from "sanity/presentation";
import { structureTool } from "sanity/structure";

import { resolve } from "@/sanity/presentation/resolve";
import { dataset, previewOrigin, projectId, studioPath } from "@/sanity/project";
import { schemaTypes } from "@/sanity/schemaTypes";

const singletonTypes = new Set(["homePage", "siteSettings"]);

export default defineConfig({
  name: "default",
  title: "THS marketing",
  projectId,
  dataset,
  basePath: studioPath,
  plugins: [
    structureTool({
      structure: (S) =>
        S.list()
          .title("Marketing")
          .items([
            S.listItem()
              .title("Home")
              .child(S.document().schemaType("homePage").documentId("homePage")),
            S.listItem()
              .title("Settings")
              .child(
                S.document().schemaType("siteSettings").documentId("siteSettings"),
              ),
            S.documentTypeListItem("practicePage").title("Practices"),
            S.documentTypeListItem("landingPage").title("Landing pages"),
            S.documentTypeListItem("policyPage").title("Policies"),
            S.documentTypeListItem("testimonial").title("Testimonials"),
            S.documentTypeListItem("partner").title("Partners"),
          ]),
    }),
    presentationTool({
      resolve,
      previewUrl: {
        initial: previewOrigin,
        previewMode: {
          enable: "/api/draft-mode/enable",
        },
      },
    }),
  ],
  schema: { types: schemaTypes },
  document: {
    newDocumentOptions: (previous, { creationContext }) => {
      if (creationContext.type === "global") {
        return previous.filter(
          (template) => !singletonTypes.has(template.templateId),
        );
      }
      return previous;
    },
    actions: (previous, context) => {
      if (!singletonTypes.has(context.schemaType)) return previous;
      return previous.filter(
        (action) => action.action !== "duplicate" && action.action !== "delete",
      );
    },
  },
});
