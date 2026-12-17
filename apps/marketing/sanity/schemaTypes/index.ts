import { defineArrayMember, defineField, defineType } from "sanity";
import { INTAKE_FORM_META, INTAKE_KINDS, isIntakeKind } from "@ths/backend/intake";

import {
  assertSingleLeadingHero,
  HOME_DOCUMENT_ID,
  PAGE_TYPES,
  parseSlug,
  SETTINGS_DOCUMENT_ID,
} from "@/lib/cms/paths";

const pageReferenceTargets = PAGE_TYPES.map((type) => ({ type }));

const restrictedText = [
  defineArrayMember({
    type: "block",
    styles: [
      { title: "Normal", value: "normal" },
      { title: "Heading 2", value: "h2" },
      { title: "Heading 3", value: "h3" },
    ],
    lists: [
      { title: "Bullet", value: "bullet" },
      { title: "Number", value: "number" },
    ],
    marks: {
      decorators: [
        { title: "Strong", value: "strong" },
        { title: "Emphasis", value: "em" },
      ],
      annotations: [
        {
          name: "link",
          type: "object",
          title: "Link",
          fields: [
            defineField({
              name: "href",
              type: "url",
              validation: (rule) =>
                rule.uri({ scheme: ["http", "https", "mailto", "tel"] }),
            }),
          ],
        },
      ],
    },
  }),
];

function linkField(name: string, title: string) {
  return defineField({
    name,
    title,
    type: "link",
  });
}

export function uniqueSlugMessage(
  value: unknown,
  context: {
    getClient: (args: { apiVersion: string }) => {
      fetch: <T>(query: string, params: Record<string, unknown>) => Promise<T>;
    };
    document?: { _id?: string } | null;
  },
): Promise<true | string> {
  const current =
    value && typeof value === "object" && "current" in value ? value.current : value;
  const slug = parseSlug(current);
  if (!slug) return Promise.resolve("Use one lowercase kebab-case segment that is not reserved.");
  const client = context.getClient({ apiVersion: "2026-02-01" });
  const publishedId = (context.document?._id ?? "").replace(/^drafts\./, "");
  return client
    .fetch<number>(
      `count(*[_type in ["practicePage","landingPage","policyPage"] && slug.current == $slug && !(_id in [$id, $draft])])`,
      { slug, id: publishedId, draft: `drafts.${publishedId}` },
    )
    .then((count) => (count === 0 ? true : "Another page already uses that address."));
}

function sectionsField() {
  return defineField({
  name: "sections",
  type: "array",
  of: [
    defineArrayMember({ type: "hero" }),
    defineArrayMember({ type: "practiceDirectory" }),
    defineArrayMember({ type: "benefits" }),
    defineArrayMember({ type: "imageText" }),
    defineArrayMember({ type: "orderingSteps" }),
    defineArrayMember({ type: "promotionReference" }),
    defineArrayMember({ type: "productCollection" }),
    defineArrayMember({ type: "workflowKit" }),
    defineArrayMember({ type: "testimonials" }),
    defineArrayMember({ type: "partners" }),
    defineArrayMember({ type: "faq" }),
    defineArrayMember({ type: "quoteCta" }),
    defineArrayMember({ type: "intakeForm" }),
    defineArrayMember({ type: "richText" }),
  ],
  validation: (rule) =>
    rule.required().min(1).max(16).custom((sections) => {
      const list = Array.isArray(sections)
        ? sections.flatMap((section) =>
            section && typeof section === "object" ? [section as { _type?: string }] : [],
          )
        : [];
      return assertSingleLeadingHero(list) ?? true;
    }),
  });
}

const seoFields = [
  defineField({ name: "title", type: "string" }),
  defineField({ name: "description", type: "text", rows: 3 }),
  defineField({ name: "noIndex", type: "boolean", initialValue: false }),
];

export const schemaTypes = [
  defineType({
    name: "link",
    type: "object",
    fields: [
      defineField({ name: "label", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "destination",
        type: "string",
        options: {
          list: [
            { title: "Marketing page", value: "page" },
            { title: "Shop path", value: "shop" },
            { title: "External HTTPS", value: "external" },
            { title: "Email", value: "email" },
            { title: "Phone", value: "phone" },
            { title: "Contact page", value: "contact" },
            { title: "Pricing request page", value: "quote" },
            { title: "Individual supplies page", value: "individual" },
            { title: "Credit application page", value: "creditApplication" },
          ],
        },
        validation: (rule) => rule.required(),
      }),
      defineField({
        name: "page",
        type: "reference",
        to: pageReferenceTargets,
        hidden: ({ parent }) => parent?.destination !== "page",
      }),
      defineField({
        name: "shopPath",
        type: "string",
        hidden: ({ parent }) => parent?.destination !== "shop",
      }),
      defineField({
        name: "href",
        type: "url",
        validation: (rule) => rule.uri({ scheme: ["https"] }),
        hidden: ({ parent }) => parent?.destination !== "external",
      }),
      defineField({
        name: "email",
        type: "string",
        hidden: ({ parent }) => parent?.destination !== "email",
      }),
      defineField({
        name: "phone",
        type: "string",
        hidden: ({ parent }) => parent?.destination !== "phone",
      }),
    ],
  }),
  defineType({
    name: "seo",
    type: "object",
    fields: seoFields,
  }),
  defineType({
    name: "provenance",
    type: "object",
    fields: [
      defineField({ name: "sourcePath", type: "string" }),
      defineField({ name: "sourceHash", type: "string" }),
    ],
  }),
  defineType({
    name: "hero",
    type: "object",
    fields: [
      defineField({ name: "eyebrow", type: "string" }),
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({ name: "summary", type: "text", rows: 3 }),
      defineField({
        name: "image",
        type: "image",
        options: { hotspot: true },
        fields: [defineField({ name: "alt", type: "string" })],
      }),
      linkField("primaryLink", "Primary link"),
      linkField("secondaryLink", "Secondary link"),
      defineField({
        name: "promotionId",
        type: "string",
        description: "Stable Convex promotion id. Prices stay in Convex.",
      }),
    ],
  }),
  defineType({
    name: "practiceDirectory",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "mode",
        type: "string",
        options: {
          list: [
            { title: "Published practices", value: "published" },
            { title: "Selected practices", value: "selected" },
          ],
        },
        initialValue: "published",
        validation: (rule) => rule.required(),
      }),
      defineField({
        name: "practices",
        type: "array",
        of: [defineArrayMember({ type: "reference", to: [{ type: "practicePage" }] })],
        hidden: ({ parent }) => parent?.mode !== "selected",
      }),
    ],
  }),
  defineType({
    name: "benefits",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "variant",
        type: "string",
        options: {
          list: [
            { title: "Benefits", value: "benefit" },
            { title: "Audience", value: "audience" },
            { title: "Stats", value: "stat" },
          ],
        },
        validation: (rule) => rule.required(),
      }),
      defineField({
        name: "items",
        type: "array",
        of: [
          defineArrayMember({
            type: "object",
            fields: [
              defineField({ name: "title", type: "string", validation: (rule) => rule.required() }),
              defineField({ name: "text", type: "text", rows: 3 }),
              defineField({ name: "value", type: "string" }),
              defineField({ name: "countSource", type: "string", options: { list: ["none", "products", "brands"] }, initialValue: "none" }),
              linkField("link", "Link"),
            ],
          }),
        ],
        validation: (rule) => rule.max(12),
      }),
    ],
  }),
  defineType({
    name: "imageText",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string" }),
      defineField({ name: "body", type: "array", of: restrictedText }),
      defineField({
        name: "image",
        type: "image",
        options: { hotspot: true },
        fields: [defineField({ name: "alt", type: "string", validation: (rule) => rule.required() })],
      }),
      defineField({
        name: "alignment",
        type: "string",
        options: { list: ["start", "end"] },
        initialValue: "start",
      }),
      linkField("link", "Link"),
    ],
  }),
  defineType({
    name: "orderingSteps",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "steps",
        type: "array",
        of: [
          defineArrayMember({
            type: "object",
            fields: [
              defineField({ name: "title", type: "string", validation: (rule) => rule.required() }),
              defineField({ name: "text", type: "text", rows: 3, validation: (rule) => rule.required() }),
              linkField("link", "Link"),
            ],
          }),
        ],
        validation: (rule) => rule.required().min(1).max(8),
      }),
    ],
  }),
  defineType({
    name: "promotionReference",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "promotionIds",
        type: "array",
        of: [defineArrayMember({ type: "string" })],
        description: "Stable Convex promotion ids. Do not copy prices or rules.",
      }),
    ],
  }),
  defineType({
    name: "productCollection",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "mode",
        type: "string",
        options: { list: ["products", "category"] },
        validation: (rule) => rule.required(),
      }),
      defineField({
        name: "productIds",
        type: "array",
        of: [defineArrayMember({ type: "string" })],
        description: "Use product SKU codes, which stay the same when the shop catalog moves.",
      }),
      defineField({ name: "categorySlug", type: "string" }),
    ],
  }),
  defineType({
    name: "workflowKit",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "kits",
        type: "array",
        of: [
          defineArrayMember({
            type: "object",
            fields: [
              defineField({ name: "title", type: "string", validation: (rule) => rule.required() }),
              defineField({ name: "description", type: "text", rows: 3 }),
              defineField({
                name: "productIds",
                type: "array",
                of: [defineArrayMember({ type: "string" })],
                description: "Use product SKU codes, which stay the same when the shop catalog moves. Each one is named on the page and links to its product.",
                validation: (rule) => rule.max(6),
              }),
              defineField({
                name: "link",
                title: "Shop link",
                type: "link",
                description:
                  "Where “Shop all” goes, usually a shop category (/categories/needles-syringes) or search (/search?q=bacteriostatic+water). Name the products in the label.",
              }),
            ],
          }),
        ],
        validation: (rule) => rule.max(8),
      }),
    ],
  }),
  defineType({
    name: "testimonials",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "items",
        type: "array",
        of: [defineArrayMember({ type: "reference", to: [{ type: "testimonial" }] })],
        validation: (rule) => rule.max(8),
      }),
    ],
  }),
  defineType({
    name: "partners",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "items",
        type: "array",
        of: [defineArrayMember({ type: "reference", to: [{ type: "partner" }] })],
        validation: (rule) => rule.max(12),
      }),
    ],
  }),
  defineType({
    name: "faq",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "items",
        type: "array",
        of: [
          defineArrayMember({
            type: "object",
            fields: [
              defineField({ name: "question", type: "string", validation: (rule) => rule.required() }),
              defineField({
                name: "answer",
                type: "array",
                of: restrictedText,
                validation: (rule) => rule.required(),
              }),
            ],
          }),
        ],
        validation: (rule) => rule.required().min(1).max(12),
      }),
    ],
  }),
  defineType({
    name: "quoteCta",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({ name: "text", type: "text", rows: 3 }),
      linkField("link", "Destination"),
    ],
  }),
  defineType({
    name: "intakeForm",
    title: "Intake form",
    type: "object",
    fields: [
      defineField({
        name: "formKind",
        title: "Form",
        type: "string",
        options: {
          list: INTAKE_KINDS.map((kind) => ({
            title: INTAKE_FORM_META[kind].label,
            value: kind,
          })),
        },
        validation: (rule) => rule.required(),
      }),
      defineField({ name: "eyebrow", type: "string" }),
      defineField({ name: "heading", type: "string", validation: (rule) => rule.required() }),
      defineField({ name: "intro", type: "text", rows: 3 }),
      defineField({
        name: "highlights",
        type: "array",
        of: [defineArrayMember({ type: "string" })],
        validation: (rule) => rule.max(6),
      }),
      defineField({
        name: "layout",
        type: "string",
        options: {
          list: [
            { title: "Split (copy beside form)", value: "split" },
            { title: "Stacked (copy above form)", value: "stacked" },
          ],
        },
        description:
          "Leave blank for automatic layout (stacked for Credit Applications, split for other forms).",
      }),
      defineField({
        name: "campaign",
        type: "string",
        validation: (rule) => rule.max(120),
        description: "Optional campaign or promo label shown with submissions in WMS.",
      }),
      defineField({
        name: "practiceContext",
        type: "string",
        validation: (rule) => rule.max(200),
        hidden: ({ parent }) => parent?.formKind !== "quote",
        description:
          "Optional pre-filled practice context for quote requests. Leave blank on a practice page to use that page's name.",
      }),
      defineField({
        name: "productContext",
        type: "string",
        validation: (rule) => rule.max(200),
        hidden: ({ parent }) => parent?.formKind !== "quote",
        description: "Optional pre-filled product context for quote requests.",
      }),
    ],
    preview: {
      select: { title: "heading", formKind: "formKind", campaign: "campaign" },
      prepare({ title, formKind, campaign }) {
        const label = isIntakeKind(formKind) ? INTAKE_FORM_META[formKind].label : "Select a form";
        const cleanCampaign = typeof campaign === "string" ? campaign.trim() : "";
        return {
          title: typeof title === "string" && title.trim() ? title : label,
          subtitle: cleanCampaign ? `${label} | ${cleanCampaign}` : label,
        };
      },
    },
  }),
  defineType({
    name: "richText",
    type: "object",
    fields: [
      defineField({ name: "heading", type: "string" }),
      defineField({
        name: "body",
        type: "array",
        of: [
          ...restrictedText,
          defineArrayMember({
            type: "image",
            options: { hotspot: true },
            fields: [
              defineField({
                name: "alt",
                type: "string",
                validation: (rule) => rule.required(),
              }),
            ],
          }),
        ],
        validation: (rule) => rule.required(),
      }),
    ],
  }),
  defineType({
    name: "testimonial",
    type: "document",
    fields: [
      defineField({ name: "quote", type: "text", rows: 4, validation: (rule) => rule.required() }),
      defineField({ name: "author", type: "string", validation: (rule) => rule.required() }),
      defineField({ name: "role", type: "string" }),
      defineField({ name: "organization", type: "string" }),
      defineField({ name: "provenance", type: "provenance" }),
    ],
    preview: { select: { title: "author", subtitle: "organization" } },
  }),
  defineType({
    name: "partner",
    type: "document",
    fields: [
      defineField({ name: "name", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "logo",
        type: "image",
        options: { hotspot: true },
        fields: [defineField({ name: "alt", type: "string" })],
      }),
      defineField({
        name: "url",
        type: "url",
        validation: (rule) => rule.uri({ scheme: ["https"] }),
      }),
      defineField({ name: "provenance", type: "provenance" }),
    ],
  }),
  defineType({
    name: "siteSettings",
    type: "document",
    fields: [
      defineField({ name: "brandName", type: "string", validation: (rule) => rule.required() }),
      defineField({ name: "defaultTitle", type: "string", validation: (rule) => rule.required() }),
      defineField({ name: "defaultDescription", type: "text", rows: 3 }),
      defineField({ name: "announcementEnabled", type: "boolean", initialValue: false }),
      defineField({ name: "announcementText", type: "string" }),
      defineField({ name: "announcementLabel", type: "string" }),
      defineField({
        name: "announcementHref",
        type: "string",
        description:
          "For sales, use /products/product-slug?sku=SKU. The shop supplies the product name and current sale price. Expired or missing offers stay hidden.",
      }),
      defineField({ name: "contactEmail", type: "string" }),
      defineField({ name: "contactPhone", type: "string" }),
      defineField({ name: "addressLine1", type: "string" }),
      defineField({ name: "city", type: "string" }),
      defineField({ name: "region", type: "string" }),
      defineField({ name: "postalCode", type: "string" }),
      defineField({ name: "provenance", type: "provenance" }),
    ],
  }),
  defineType({
    name: "homePage",
    type: "document",
    fields: [
      defineField({ name: "title", type: "string", validation: (rule) => rule.required() }),
      defineField({ name: "seo", type: "seo" }),
      sectionsField(),
      defineField({ name: "provenance", type: "provenance" }),
    ],
  }),
  defineType({
    name: "practicePage",
    type: "document",
    fields: [
      defineField({ name: "title", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "slug",
        type: "slug",
        validation: (rule) => rule.required().custom((value, context) => uniqueSlugMessage(value, context)),
      }),
      defineField({ name: "directoryLabel", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "directoryIcon",
        type: "string",
        options: {
          list: ["surgery", "home", "urgent", "medical-group", "nursing", "hospice"],
        },
      }),
      defineField({ name: "directoryOrder", type: "number" }),
      defineField({ name: "seo", type: "seo" }),
      sectionsField(),
      defineField({ name: "provenance", type: "provenance" }),
    ],
  }),
  defineType({
    name: "landingPage",
    type: "document",
    fields: [
      defineField({ name: "title", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "slug",
        type: "slug",
        validation: (rule) => rule.required().custom((value, context) => uniqueSlugMessage(value, context)),
      }),
      defineField({ name: "seo", type: "seo" }),
      sectionsField(),
      defineField({ name: "provenance", type: "provenance" }),
    ],
  }),
  defineType({
    name: "policyPage",
    type: "document",
    fields: [
      defineField({ name: "title", type: "string", validation: (rule) => rule.required() }),
      defineField({
        name: "slug",
        type: "slug",
        validation: (rule) => rule.required().custom((value, context) => uniqueSlugMessage(value, context)),
      }),
      defineField({ name: "effectiveDate", type: "date" }),
      defineField({ name: "seo", type: "seo" }),
      sectionsField(),
      defineField({ name: "provenance", type: "provenance" }),
    ],
  }),
];

export const singletonIds = {
  homePage: HOME_DOCUMENT_ID,
  siteSettings: SETTINGS_DOCUMENT_ID,
} as const;
