import { formBuilderPlugin } from "@payloadcms/plugin-form-builder";

import { CONTACT_EMAIL } from "@/lib/contact-config";

export const contactFormBuilderPlugin = formBuilderPlugin({
  defaultToEmail: CONTACT_EMAIL,
  fields: {
    payment: false,
    date: false,
    upload: false,
    state: false,
    country: false,
  },
  formOverrides: {
    admin: {
      group: "Content",
    },
    fields: ({ defaultFields }) => [
      {
        name: "slug",
        type: "text",
        unique: true,
        index: true,
        admin: {
          position: "sidebar",
          description: "Site key used to render this form (e.g. contact).",
        },
      },
      ...defaultFields,
    ],
  },
  formSubmissionOverrides: {
    admin: {
      group: "Content",
    },
  },
});
