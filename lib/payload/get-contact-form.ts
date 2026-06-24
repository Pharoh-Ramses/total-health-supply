import type { FormFieldBlock } from "@payloadcms/plugin-form-builder/types";

import { getPayloadClient } from "@/lib/payload/client";
import {
  CONTACT_FORM_SLUG,
  defaultContactForm,
} from "@/lib/payload/contact-form-defaults";
import { cachePayloadQuery } from "@/lib/payload/cache";

export type SiteFormField = FormFieldBlock & {
  blockName?: string | null;
  id?: string | null;
};

export type SiteForm = {
  id: string;
  title: string;
  slug: string | null;
  fields: SiteFormField[];
  submitButtonLabel: string | null;
  confirmationType: "message" | "redirect";
  confirmationMessage: unknown;
  redirectUrl: string | null;
};

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function mapForm(doc: Record<string, unknown>): SiteForm {
  const fields = Array.isArray(doc.fields)
    ? (doc.fields as SiteFormField[])
    : [];

  const redirect =
    typeof doc.redirect === "object" && doc.redirect !== null
      ? (doc.redirect as Record<string, unknown>)
      : null;

  return {
    id: String(doc.id),
    title: asString(doc.title) ?? defaultContactForm.title,
    slug: asString(doc.slug),
    fields,
    submitButtonLabel: asString(doc.submitButtonLabel),
    confirmationType:
      doc.confirmationType === "redirect" ? "redirect" : "message",
    confirmationMessage: doc.confirmationMessage,
    redirectUrl: asString(redirect?.url),
  };
}

async function getPayloadContactForm(): Promise<SiteForm | null> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "forms",
    depth: 0,
    limit: 1,
    where: { slug: { equals: CONTACT_FORM_SLUG } },
  });

  const doc = result.docs[0] as unknown as Record<string, unknown> | undefined;
  if (!doc) {
    return null;
  }

  return mapForm(doc);
}

const getCachedContactForm = cachePayloadQuery(
  getPayloadContactForm,
  ["payload", "contact-form"],
  { revalidate: 300, tags: ["contact-form"] },
);

export async function getContactForm(): Promise<SiteForm> {
  const cmsForm = await getCachedContactForm();

  if (cmsForm && cmsForm.fields.length > 0) {
    return cmsForm;
  }

  return {
    id: "default-contact-form",
    title: defaultContactForm.title,
    slug: defaultContactForm.slug,
    fields: defaultContactForm.fields,
    submitButtonLabel: defaultContactForm.submitButtonLabel,
    confirmationType: defaultContactForm.confirmationType,
    confirmationMessage: defaultContactForm.confirmationMessage,
    redirectUrl: null,
  };
}
