import { marketingPracticePages } from "@ths/site-routing";

export type FooterLink = {
  label: string;
  href?: string;
  external?: boolean;
};

export const FOOTER_TAGLINE =
  "Your trusted partner for comprehensive medical and surgical supplies.";

export const FOOTER_OFFICE_HOURS = "Monday – Friday, 8:30am – 5:30pm PT";

const footerCity = "Irvine";
const footerRegion = "CA";
const footerPostalCode = "92612";

export const FOOTER_ADDRESS = {
  line1: "19722 MacArthur Blvd Suite 110",
  city: footerCity,
  region: footerRegion,
  postalCode: footerPostalCode,
  country: "US",
  /** Display line for UI (derived from structured fields). */
  cityStateZip: `${footerCity}, ${footerRegion} ${footerPostalCode}`,
};

export const footerSolutionLinks: FooterLink[] = marketingPracticePages.map(
  ({ title, slug }) => ({
    label: title,
    href: `/${slug}`,
  }),
);

export const footerAccountLinks: FooterLink[] = [
  { label: "Request pricing", href: "/request-a-quote" },
  { label: "Individual supplies", href: "/individual-supplies" },
  { label: "Credit application", href: "/credit-application" },
  { label: "Contact Us", href: "/contact" },
  { label: "Become a member", href: "/sign-up?redirect_url=/welcome" },
  { label: "Member Login", href: "/sign-in" },
  { label: "Account overview", href: "/account" },
  {
    label: "Shipping and returns",
    href: "/fulfillment-policy-page",
  },
];

export const footerLegalLinks: FooterLink[] = [
  { label: "Privacy Policy", href: "/privacy-policy" },
  {
    label: "Credit Program Terms & Conditions",
    href: "/credit-program-terms-and-conditions",
  },
];

export const footerSocialLinks = [
  {
    label: "Facebook",
    href: "https://www.facebook.com/totalhealthsupply",
  },
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/company/total-health-supply/",
  },
  {
    label: "Instagram",
    href: "https://www.instagram.com/totalhealthsupply/",
  },
] as const;
