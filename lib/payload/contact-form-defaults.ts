import { CONTACT_EMAIL } from "@/lib/contact-config";
import { createLexicalParagraph } from "@/lib/payload/lexical-text";

export const CONTACT_FORM_SLUG = "contact";

export const defaultContactForm = {
  title: "Contact Us",
  slug: CONTACT_FORM_SLUG,
  fields: [
    {
      blockType: "text" as const,
      name: "name",
      label: "Name",
      required: true,
      width: 50,
    },
    {
      blockType: "email" as const,
      name: "email",
      label: "Email",
      required: true,
      width: 50,
    },
    {
      blockType: "text" as const,
      name: "phone",
      label: "Phone",
      required: false,
      width: 50,
    },
    {
      blockType: "text" as const,
      name: "subject",
      label: "Subject",
      required: false,
      width: 50,
    },
    {
      blockType: "textarea" as const,
      name: "message",
      label: "Message",
      required: true,
      width: 100,
    },
  ],
  submitButtonLabel: "Send message",
  confirmationType: "message" as const,
  confirmationMessage: createLexicalParagraph(
    "Thanks for reaching out. Our customer care team will get back to you soon.",
  ),
  emails: [
    {
      emailTo: CONTACT_EMAIL,
      subject: "Contact form submission from {{name}}",
      replyTo: "{{email}}",
      message: createLexicalParagraph(
        "You received a new contact form submission.\n\n{{*:table}}",
      ),
    },
  ],
};
