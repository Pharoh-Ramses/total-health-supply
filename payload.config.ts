import path from "node:path";
import { fileURLToPath } from "node:url";

import { postgresAdapter } from "@payloadcms/db-postgres";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import { buildConfig } from "payload";
import sharp from "sharp";

import { Brands } from "./payload/collections/Brands";
import { LegalPages } from "./payload/collections/LegalPages";
import { Media } from "./payload/collections/Media";
import { PracticeSolutions } from "./payload/collections/PracticeSolutions";
import { ProductCategories } from "./payload/collections/ProductCategories";
import { Products } from "./payload/collections/Products";
import { Users } from "./payload/collections/Users";
import { Homepage } from "./payload/globals/Homepage";

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [
    Users,
    Media,
    Brands,
    ProductCategories,
    Products,
    LegalPages,
    PracticeSolutions,
  ],
  globals: [Homepage],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET ?? "",
  typescript: {
    outputFile: path.resolve(dirname, "payload-types.ts"),
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL || "",
    },
    push: process.env.PAYLOAD_DB_PUSH === "true",
  }),
  sharp,
});
