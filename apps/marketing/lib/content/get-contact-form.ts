import { CONTACT_EMAIL } from "@/lib/contact-config";

export const CONTACT_FORM_SLUG = "contact";

export type SiteFormField = {
  blockType: "text" | "email" | "tel" | "textarea";
  name: string;
  label: string;
  required: boolean;
  width: 50 | 100;
  autoComplete?: string;
  id?: string | null;
};

export type SiteForm = {
  id: string;
  title: string;
  slug: string;
  fields: SiteFormField[];
  submitButtonLabel: string;
  confirmationType: "message" | "redirect";
  confirmationMessage: string;
  redirectUrl: string | null;
};

export const defaultContactForm: SiteForm = {
  id: "contact-form",
  title: "Contact Us",
  slug: CONTACT_FORM_SLUG,
  fields: [
    {
      blockType: "text",
      name: "name",
      label: "Name",
      required: true,
      width: 50,
      autoComplete: "name",
    },
    {
      blockType: "email",
      name: "email",
      label: "Email",
      required: true,
      width: 50,
      autoComplete: "email",
    },
    {
      blockType: "text",
      name: "company",
      label: "Company or practice",
      required: false,
      width: 50,
      autoComplete: "organization",
    },
    {
      blockType: "tel",
      name: "phone",
      label: "Phone",
      required: false,
      width: 50,
      autoComplete: "tel",
    },
    {
      blockType: "text",
      name: "subject",
      label: "Subject",
      required: false,
      width: 100,
    },
    {
      blockType: "textarea",
      name: "message",
      label: "Message",
      required: true,
      width: 100,
    },
  ],
  submitButtonLabel: "Send message",
  confirmationType: "message",
  confirmationMessage:
    "Thanks for reaching out. Our customer care team will get back to you soon.",
  redirectUrl: null,
};

export function getContactForm(): SiteForm {
  return defaultContactForm;
}

export { CONTACT_EMAIL };
