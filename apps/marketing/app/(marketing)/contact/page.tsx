import type { Metadata } from "next";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { ContactDetails } from "@/components/contact/contact-details";
import { ContactForm } from "@/components/contact/contact-form";
import { JsonLdScript } from "@/components/json-ld";
import { CONTACT_HEADLINE, CONTACT_INTRO } from "@/lib/contact-config";
import { getContactForm } from "@/lib/content/get-contact-form";
import { contactPageJsonLd } from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";

const CONTACT_TITLE = "Contact our team";
const CONTACT_DESCRIPTION =
  "Reach Total Health Supply customer care in Irvine, CA. Ask about SKUs, standing orders, or account setup — we respond to every message.";

export const metadata: Metadata = buildPageMetadata({
  title: CONTACT_TITLE,
  description: CONTACT_DESCRIPTION,
  path: "/contact",
});

export default async function ContactPage() {
  const form = await getContactForm();

  return (
    <>
      <JsonLdScript
        data={contactPageJsonLd({
          name: CONTACT_TITLE,
          description: CONTACT_DESCRIPTION,
        })}
      />
      <section className="border-b border-border bg-[linear-gradient(180deg,var(--color-primary-subtle)_0%,var(--color-bg)_100%)]">
        <div className="mx-auto w-full max-w-7xl px-6 py-14 lg:py-20">
          <Breadcrumbs
            items={[
              { name: "Home", href: "/" },
              { name: "Contact" },
            ]}
          />
          <p className="font-display text-sm font-semibold tracking-tight text-primary">
            Customer care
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
              <ContactForm form={form} sourcePath="/contact" />
            </div>
          </div>

          <ContactDetails />
        </div>
      </section>
    </>
  );
}
