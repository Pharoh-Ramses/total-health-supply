import type { ClerkProvider, UserProfile } from "@clerk/nextjs";
import type { ComponentProps } from "react";

import { shopAssetUrl } from "@/lib/seo/asset-path";

type ClerkAppearance = NonNullable<
  ComponentProps<typeof ClerkProvider>["appearance"]
>;
type UserProfileAppearance = NonNullable<
  ComponentProps<typeof UserProfile>["appearance"]
>;

const clerkVariables = {
  colorPrimary: "var(--color-primary)",
  colorPrimaryForeground: "var(--color-bg)",
  colorBackground: "var(--color-bg)",
  colorForeground: "var(--color-ink)",
  colorMuted: "var(--color-surface)",
  colorMutedForeground: "var(--color-ink-secondary)",
  colorNeutral: "var(--color-ink)",
  colorInput: "var(--color-bg)",
  colorInputForeground: "var(--color-ink)",
  colorDanger: "var(--color-danger)",
  colorSuccess: "var(--color-accent)",
  colorWarning: "var(--color-warning-ink)",
  colorRing: "color-mix(in srgb, var(--color-primary) 28%, transparent)",
  colorShadow: "oklch(0.14 0.018 230)",
  colorModalBackdrop: "oklch(0.14 0.018 230 / 0.55)",
  fontFamily: "var(--font-bricolage), system-ui, sans-serif",
  fontFamilyButtons: "var(--font-bricolage), system-ui, sans-serif",
  fontWeight: {
    normal: 400,
    medium: 500,
    semibold: 600,
    bold: 600,
  },
  borderRadius: "0.5rem",
} as const satisfies NonNullable<ClerkAppearance["variables"]>;

const clerkElements = {
  button: {
    "&[data-variant='solid']": {
      boxShadow: "none",
    },
    "&[data-variant='solid']::after": {
      display: "none",
    },
  },
  cardBox: "rounded-xl border border-border bg-bg shadow-none",
  card: "m-0 rounded-none border-0 bg-bg shadow-none",
  logoBox: "h-10",
  logoImage: "size-10 object-contain",
  headerTitle: "font-display font-semibold tracking-tight text-ink",
  headerSubtitle: "text-ink-secondary",
  formFieldLabel: "font-display font-medium text-ink",
  formFieldInput:
    "border border-border bg-bg text-ink shadow-none placeholder:text-muted hover:border-border-strong focus:border-primary focus:ring-2 focus:ring-primary/20 transition-[border-color,box-shadow]",
  formFieldInput__error:
    "border-danger hover:border-danger focus:border-danger focus:ring-danger/20",
  otpCodeFieldInput:
    "border border-border bg-bg text-ink shadow-none focus:border-primary focus:ring-2 focus:ring-primary/20",
  formFieldAction: "font-medium text-primary hover:text-primary-hover",
  formButtonPrimary:
    "bg-primary text-bg shadow-none hover:bg-primary-hover font-display font-medium transition-colors",
  formButtonReset:
    "font-display font-medium text-ink-secondary hover:bg-surface hover:text-ink transition-colors",
  socialButtonsBlockButton:
    "border border-border bg-bg text-ink shadow-none hover:border-border-strong hover:bg-surface font-display font-medium transition-colors",
  socialButtonsIconButton:
    "border border-border bg-bg text-ink shadow-none hover:border-border-strong hover:bg-surface transition-colors",
  alternativeMethodsBlockButton:
    "border border-border bg-bg text-ink shadow-none hover:border-border-strong hover:bg-surface font-display font-medium transition-colors",
  dividerLine: "bg-border",
  dividerText: "text-muted",
  footer: "mt-0 pt-0 border-t border-border bg-surface empty:hidden",
  footerActionText: "text-ink-secondary",
  footerActionLink: "font-medium text-primary hover:text-primary-hover",
  backLink: "text-primary hover:text-primary-hover",
  identityPreview: "rounded-lg border border-border bg-surface/60",
  identityPreviewEditButton: "text-primary hover:text-primary-hover",
  alert: "rounded-lg border border-border bg-surface text-ink",
  modalContent: "rounded-xl shadow-[var(--shadow-dropdown)]",
  modalCloseButton: "text-ink-secondary hover:bg-surface hover:text-ink",
  navbar: "me-0 border-r border-border bg-surface bg-none",
  navbarMobileMenuRow: "border-b border-border bg-surface",
  navbarMobileMenuButton: "text-ink hover:bg-surface-raised",
  navbarButton:
    "rounded-lg font-display font-medium text-ink-secondary hover:bg-bg/80 hover:text-ink transition-colors",
  navbarButton__active:
    "bg-primary-subtle text-primary hover:bg-primary-subtle hover:text-primary",
  scrollBox: "m-0 rounded-none border-0 bg-bg shadow-none",
  pageScrollBox: "bg-bg",
  profileSectionTitle: "border-b border-border",
  profileSectionTitleText: "font-display font-semibold text-ink",
  profileSectionPrimaryButton:
    "font-display font-medium text-primary hover:bg-primary-subtle/60 hover:text-primary-hover",
  actionCard: "rounded-lg border border-border bg-surface/60 shadow-none",
  badge:
    "rounded-md border border-border bg-surface font-display text-ink-secondary shadow-none",
  badge__primary: "border-primary/20 bg-primary-subtle text-primary",
  menuList:
    "rounded-lg border border-border bg-bg shadow-[var(--shadow-dropdown)]",
  menuItem: "text-ink hover:bg-surface",
  popoverBox:
    "rounded-xl border border-border bg-bg shadow-[var(--shadow-dropdown)]",
  userButtonTrigger:
    "rounded-full focus-visible:ring-2 focus-visible:ring-primary/30",
  userButtonAvatarBox: "size-9 border border-border",
  userButtonPopoverCard:
    "rounded-xl border border-border bg-bg shadow-[var(--shadow-dropdown)]",
  userButtonPopoverMain: "bg-bg",
  userButtonPopoverActionButton:
    "text-ink-secondary hover:bg-surface hover:text-ink transition-colors",
  userButtonPopoverActionButtonIcon: "text-muted",
  userButtonPopoverFooter:
    "border-t border-border bg-surface empty:hidden",
  // Clerk's device icons hard-code black fills, which read as a solid block.
  activeDeviceIcon: {
    "& path": { fill: "var(--color-border-strong)", stroke: "none" },
    "& path:last-child": { fill: "var(--color-surface-raised)" },
  },
} satisfies NonNullable<ClerkAppearance["elements"]>;

export const clerkAppearance: ClerkAppearance = {
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside",
    logoImageUrl: shopAssetUrl("/ths-logo.svg"),
    shimmer: false,
  },
  variables: clerkVariables,
  elements: clerkElements,
};

export const accountProfileAppearance = {
  elements: {
    rootBox: "w-full",
    cardBox: "w-full max-w-4xl min-h-[34rem] h-auto",
    // The account shell already titles this page; drop Clerk's "Account" heading.
    navbar: { "& h1, & h1 + p": { display: "none" } },
  },
} satisfies UserProfileAppearance;
