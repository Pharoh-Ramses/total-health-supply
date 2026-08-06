export type FooterLink = {
  label: string;
  href?: string;
  external?: boolean;
};

export const FOOTER_TAGLINE =
  "Your trusted partner for comprehensive medical and surgical supplies.";

export const FOOTER_OFFICE_HOURS = "Monday – Friday, 8:00am – 5:00pm";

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

export const footerSolutionLinks: FooterLink[] = [
  { label: "Peptides & IV Solutions", href: "/peptides-iv-solutions" },
  { label: "Urgent Care Solutions", href: "/urgent-care-solutions" },
  { label: "Medical Spa Solutions", href: "/medspa-solutions" },
  { label: "Obgyn Clinic Solutions", href: "/obgyn-solutions" },
  { label: "SUD Solutions", href: "/sud-solutions" },
  {
    label: "Direct Primary Care Solutions",
    href: "/direct-primary-care-solutions",
  },
  { label: "Concierge Medical Solutions", href: "/concierge-medical-solutions" },
  { label: "Laboratory Solutions", href: "/laboratory-solutions" },
  { label: "Assisted Living Solutions", href: "/assisted-living-solutions" },
];

export const footerAccountLinks: FooterLink[] = [
  { label: "Contact Us", href: "/contact" },
  { label: "Member Login", href: "/sign-in" },
  { label: "My Order Guide", href: "/account" },
  { label: "Credit Application" },
  {
    label: "Fulfillment & Return Policy",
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
