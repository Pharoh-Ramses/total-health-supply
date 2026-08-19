import type { CollectionConfig } from "payload";

import { authenticated } from "./access";

const hiddenPasswordPlaceholder = "placeholder-replaced-server-side";

export const Users: CollectionConfig = {
  slug: "users",
  dbName: "payload_users",
  admin: {
    useAsTitle: "email",
    group: "Admin",
    description:
      "CMS admin accounts. Invite new editors by email — they set their own password via the invitation link.",
    defaultColumns: ["email", "joinedAt"],
  },
  auth: true,
  access: {
    create: async ({ req }) => {
      if (req.user) return true;

      const { totalDocs } = await req.payload.count({
        collection: "users",
        overrideAccess: true,
      });

      return totalDocs === 0;
    },
    read: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  hooks: {
    beforeValidate: [
      ({ data, operation }) => {
        if (operation !== "create" || !data) return data;

        if (data.password !== hiddenPasswordPlaceholder) return data;

        const inviteData = { ...data };
        delete inviteData.password;
        delete inviteData["confirm-password"];

        return inviteData;
      },
    ],
  },
  fields: [],
};
