import type { Metadata } from "next";

import { ContactDetails } from "@/components/contact/contact-details";
import { ContactForm } from "@/components/contact/contact-form";
import { CONTACT_HEADLINE, CONTACT_INTRO } from "@/lib/contact-config";
import { getContactForm } from "@/lib/payload/get-contact-form";

export const metadata: Metadata = {
  title: "Contact Us",
  description:
    "Get in touch with Total Health Supply. Share feedback, ask questions, or reach our customer care team in Irvine, CA.",
};

export default async function ContactPage() {
  const form = await getContactForm();

  return (
    <>
      <section className="border-b border-border bg-surface/50">
        <div className="mx-auto w-full max-w-7xl px-6 py-14 lg:py-20">
          <p className="font-display text-sm font-medium text-primary">
            Contact
          </p>
          <h1 className="mt-3 max-w-2xl text-balance font-display text-[clamp(2rem,4vw+0.5rem,3rem)] font-semibold leading-tight tracking-[-0.03em] text-ink">
            {CONTACT_HEADLINE}
          </h1>
          <p className="mt-5 max-w-2xl text-pretty text-lg text-ink-secondary">
            {CONTACT_INTRO}
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-6 py-14 lg:py-20">
        <div className="grid gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-start">
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">
              Send us a message
            </h2>
            <p className="mt-2 text-sm text-ink-secondary">
              Fill out the form below and we&apos;ll respond as soon as we can.
            </p>
            <div className="mt-8">
              <ContactForm form={form} />
            </div>
          </div>

          <ContactDetails />
        </div>
      </section>
    </>
  );
}
