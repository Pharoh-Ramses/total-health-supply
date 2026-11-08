import { AppAnchor } from "@/components/app-anchor";

import { SiteLogo } from "@/components/site-logo";
import {
  CONTACT_EMAIL,
  CONTACT_PHONE,
  CONTACT_PHONE_HREF,
} from "@/lib/contact-config";
import {
  FOOTER_ADDRESS,
  FOOTER_OFFICE_HOURS,
  FOOTER_TAGLINE,
  footerAccountLinks,
  footerSocialLinks,
  type FooterLink,
} from "@/lib/footer-config";

type SiteFooterProps = {
  careLinks: FooterLink[];
  legalLinks: FooterLink[];
  contactEmail?: string | null;
  contactPhone?: string | null;
};

function FooterNavColumn({
  title,
  links,
  id,
}: {
  title: string;
  links: FooterLink[];
  id?: string;
}) {
  return (
    <div>
      <h2 id={id} className="font-display text-sm font-semibold text-ink">{title}</h2>
      <ul className="mt-3 sm:mt-4 sm:space-y-2.5">
        {links.map((link) => (
          <li key={link.href ?? link.label}>
            {link.href ? (
              <AppAnchor
                href={link.href}
                className={footerLinkClass}
                {...(link.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
              >
                {link.label}
              </AppAnchor>
            ) : (
              <span className="font-display text-sm text-ink-secondary">
                {link.label}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SocialIcon({ label }: { label: (typeof footerSocialLinks)[number]["label"] }) {
  switch (label) {
    case "Facebook":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-current">
          <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z" />
        </svg>
      );
    case "LinkedIn":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-current">
          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v3.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124zm1.777 13.019H3.555V9h3.559v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
        </svg>
      );
    case "Instagram":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-current">
          <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
        </svg>
      );
  }
}

const footerLinkClass =
  "inline-flex min-h-11 items-center font-display text-sm text-ink-secondary transition-colors hover:text-primary sm:min-h-0";
const contactLinkClass =
  "inline-flex min-h-11 items-center font-display text-sm text-primary hover:underline sm:min-h-0";

export function SiteFooter({
  careLinks,
  legalLinks,
  contactEmail,
  contactPhone,
}: SiteFooterProps) {
  const email = contactEmail?.trim() || CONTACT_EMAIL;
  const phone = contactPhone?.trim() || CONTACT_PHONE;
  const phoneHref = phone === CONTACT_PHONE ? CONTACT_PHONE_HREF : `tel:${phone.replace(/[^\d+]/g, "")}`;
  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <div className="mx-auto w-full max-w-7xl px-6 py-12">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4 lg:gap-8">
          <div className="col-span-2 lg:col-span-1">
            <SiteLogo compact />
            <p className="mt-4 max-w-xs text-pretty text-sm text-ink-secondary">
              {FOOTER_TAGLINE}
            </p>
            <p className="mt-4 max-w-xs text-pretty font-display text-xs leading-relaxed text-muted">
              Catalog information is for purchasing and inventory. It is not
              clinical or treatment advice.
            </p>
          </div>

          {careLinks.length > 0 ? (
            <FooterNavColumn id="care-settings" title="Care settings" links={careLinks} />
          ) : null}

          <FooterNavColumn title="Account & support" links={footerAccountLinks} />

          <div className="col-span-2 grid content-start gap-8 sm:grid-cols-2 lg:col-span-1 lg:grid-cols-1">
            <div>
              <h2 className="font-display text-sm font-semibold text-ink">
                Office hours
              </h2>
              <p className="mt-4 font-display text-sm text-ink-secondary">
                {FOOTER_OFFICE_HOURS}
              </p>
            </div>

            <div>
              <h2 className="font-display text-sm font-semibold text-ink">
                Connect with us
              </h2>
              <address className="mt-4 not-italic">
                <p className="font-display text-sm text-ink-secondary">
                  {FOOTER_ADDRESS.line1}
                </p>
                <p className="font-display text-sm text-ink-secondary">
                  {FOOTER_ADDRESS.cityStateZip}
                </p>
                <p className="mt-1">
                  <a href={phoneHref} className={contactLinkClass}>
                    {phone}
                  </a>
                </p>
                <p>
                  <a href={`mailto:${email}`} className={contactLinkClass}>
                    {email}
                  </a>
                </p>
              </address>

              <ul className="mt-3 flex flex-wrap gap-2">
                {footerSocialLinks.map((social) => (
                  <li key={social.label}>
                    <a
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex size-11 items-center justify-center rounded-full border border-border text-ink-secondary transition-colors hover:border-primary hover:bg-primary-subtle hover:text-primary"
                      aria-label={social.label}
                    >
                      <SocialIcon label={social.label} />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-border px-6 py-4">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {legalLinks.length > 0 ? (
            <nav aria-label="Policies" className="lg:order-2">
              <ul className="flex flex-wrap gap-x-5">
                {legalLinks.map((link) => (
                  <li key={link.href ?? link.label}>
                    <AppAnchor
                      href={link.href ?? "/"}
                      className="inline-flex min-h-11 items-center font-display text-xs text-ink-secondary transition-colors hover:text-primary lg:min-h-0"
                    >
                      {link.label}
                    </AppAnchor>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <p className="font-display text-xs text-muted">
            <span>© {new Date().getFullYear()} Total Health Supply. All rights reserved.</span>{" "}
            <span>Irvine, California · Medical &amp; surgical wholesale</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
