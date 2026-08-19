import type { CollectionConfig } from "payload";

import { authenticated } from "./access";
import { metaDataFields } from "./Customers";

export const MembershipPlans: CollectionConfig = {
  slug: "membership-plans",
  dbName: "payload_membership_plans",
  labels: {
    singular: "Membership plan",
    plural: "Membership plans",
  },
  admin: {
    useAsTitle: "name",
    defaultColumns: ["name", "slug", "status", "wooCommerceId"],
    group: "Commerce",
  },
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: "wooCommerceId",
      type: "number",
      label: "WooCommerce membership plan ID",
      unique: true,
      index: true,
      required: true,
    },
    { name: "name", type: "text", required: true, index: true },
    { name: "slug", type: "text", index: true },
    { name: "status", type: "text", index: true },
    { name: "accessMethod", type: "text", label: "Access method" },
    {
      name: "metaData",
      type: "array",
      label: "WooCommerce metadata",
      fields: metaDataFields(),
    },
    { name: "rawData", type: "json", label: "Raw WooCommerce data" },
    {
      name: "importedAt",
      type: "date",
      label: "Imported at",
      admin: { readOnly: true },
    },
    {
      name: "lastSyncedAt",
      type: "date",
      label: "Last synced at",
      admin: { readOnly: true },
    },
  ],
};
