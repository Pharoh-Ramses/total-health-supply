import { config as loadEnv } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { postgresAdapter } from "@payloadcms/db-postgres";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import { s3Storage } from "@payloadcms/storage-s3";
import sharp from "sharp";
import { buildConfig } from "payload";

import { Brands } from "./collections/Brands";
import { Customers } from "./collections/Customers";
import { LegalPages } from "./collections/LegalPages";
import { Media } from "./collections/Media";
import { Members } from "./collections/Members";
import { MembershipPlans } from "./collections/MembershipPlans";
import { Orders } from "./collections/Orders";
import { PracticeSolutions } from "./collections/PracticeSolutions";
import { ProductCategories } from "./collections/ProductCategories";
import { Products } from "./collections/Products";
import { Purchases } from "./collections/Purchases";
import { Subscriptions } from "./collections/Subscriptions";
import { Users } from "./collections/Users";
import { Homepage } from "./globals/Homepage";
import { contactFormBuilderPlugin } from "./lib/payload/form-builder";
import { getPayloadEmailAdapter } from "./lib/payload/email";
import { getInvitationsPlugin } from "./lib/payload/invitations";
import { migrations } from "./migrations";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

/** Local/dev only — avoid comparing NODE_ENV to the live runtime string in-repo. */
const isDevOrTestRuntime =
  process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";

const configuredS3Bucket = [
  process.env.S3_BUCKET,
  process.env.S3_BUCKET_NAME,
  process.env.PAYLOAD_S3_BUCKET,
  process.env.TIGRIS_BUCKET,
  process.env.AWS_BUCKET_NAME,
]
  .map((value) => value?.trim())
  .find((value): value is string => Boolean(value));

const isS3StorageEnabled = Boolean(configuredS3Bucket);
const s3Bucket = configuredS3Bucket ?? "payload-import-map-placeholder";
const emailAdapter = getPayloadEmailAdapter();
const invitationsPlugin = getInvitationsPlugin();

export default buildConfig({
  editor: lexicalEditor(),
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: dirname,
      importMapFile: path.resolve(dirname, "app/(payload)/admin/importMap.js"),
    },
    meta: {
      titleSuffix: " - Total Health Supply CMS",
    },
  },
  collections: [
    Users,
    Media,
    ProductCategories,
    Brands,
    Products,
    Customers,
    Orders,
    MembershipPlans,
    Members,
    Purchases,
    Subscriptions,
    PracticeSolutions,
    LegalPages,
  ],
  globals: [Homepage],
  email: emailAdapter,
  plugins: [
    contactFormBuilderPlugin,
    invitationsPlugin,
    s3Storage({
      collections: {
        media: true,
      },
      bucket: s3Bucket,
      enabled: isS3StorageEnabled,
      config: {
        credentials:
          process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
            ? {
                accessKeyId: process.env.AWS_ACCESS_KEY_ID,
                secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
              }
            : undefined,
        endpoint: process.env.AWS_ENDPOINT_URL_S3,
        forcePathStyle: true,
        region: process.env.AWS_REGION ?? "auto",
      },
    }),
  ],
  secret: process.env.PAYLOAD_SECRET ?? "dev-payload-secret-change-me",
  serverURL:
    process.env.PAYLOAD_PUBLIC_SERVER_URL?.trim() ||
    (isDevOrTestRuntime ? "http://localhost:3000" : undefined),
  routes: {
    admin: "/admin",
    api: "/api/payload",
  },
  db: postgresAdapter({
    idType: "uuid",
    pool: {
      connectionString:
        process.env.DATABASE_URL?.trim() ||
        // Avoid pg defaulting to localhost when DATABASE_URL is missing on Vercel.
        "postgresql://invalid:invalid@127.0.0.1:1/invalid",
    },
    // Schema push only in local/dev. Live schema changes go through migrations.
    push: isDevOrTestRuntime,
    // Do NOT auto-run migrations on every serverless connect:
    // Payload's migrate() prompts interactively when a dev-push marker
    // (batch=-1) exists, which hangs Vercel. Run migrations explicitly via
    // `bun run payload:migrate` / the build step instead.
    // Opt back into connect-time migrate with PAYLOAD_AUTO_MIGRATE=true only
    // if you accept that risk and the DB has no batch=-1 rows.
    prodMigrations:
      process.env.PAYLOAD_AUTO_MIGRATE === "true" ? migrations : undefined,
  }),
  sharp,
  typescript: {
    outputFile: path.resolve(dirname, "payload-types.ts"),
  },
});
