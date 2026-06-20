<!-- SEED -->
---
name: Total Health Supply
description: Precise medical supply commerce — calm, capable, search-first
colors:
  bg: "oklch(1.000 0.000 0)"
  surface: "oklch(0.975 0.008 230)"
  surface-raised: "oklch(0.955 0.012 230)"
  ink: "oklch(0.22 0.025 230)"
  ink-secondary: "oklch(0.42 0.020 230)"
  muted: "oklch(0.52 0.018 230)"
  primary: "oklch(0.48 0.13 228)"
  primary-hover: "oklch(0.42 0.14 228)"
  primary-subtle: "oklch(0.94 0.025 228)"
  accent: "oklch(0.58 0.16 162)"
  accent-subtle: "oklch(0.93 0.04 162)"
  danger: "oklch(0.52 0.18 25)"
  border: "oklch(0.90 0.012 230)"
  border-strong: "oklch(0.82 0.015 230)"
typography:
  display:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 5vw + 0.5rem, 3.75rem)"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "clamp(1.5rem, 2vw + 0.5rem, 2rem)"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Literata, Georgia, serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0.005em"
  label:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.01em"
rounded:
  sm: "6px"
  md: "10px"
  lg: "14px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  2xl: "64px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.bg}"
    rounded: "{rounded.md}"
    padding: "12px 24px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.bg}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "12px 24px"
  input:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
  badge-in-stock:
    backgroundColor: "{colors.accent-subtle}"
    textColor: "oklch(0.35 0.10 162)"
    rounded: "{rounded.sm}"
    padding: "4px 10px"
---

## Overview

**The Supply Room** — Sterile supply room at dawn: crisp fluorescent clarity, organized rows, calm confidence. A restrained commerce system where typography and whitespace carry trust, and saturated color appears only on actions and status. Pure white surfaces; brand lives in teal-blue primary and clinical green accent.

Mood: precise, breathable, operationally confident. Not hospital-marketing, not SaaS dashboard.

## Colors

| Role | Token | OKLCH | Use |
|------|-------|-------|-----|
| Background | `--color-bg` | `oklch(1.000 0.000 0)` | Page canvas — pure white |
| Surface | `--color-surface` | `oklch(0.975 0.008 230)` | Subtle section bands, table stripes |
| Ink | `--color-ink` | `oklch(0.22 0.025 230)` | Body text, headings |
| Primary | `--color-primary` | `oklch(0.48 0.13 228)` | CTAs, links, focus rings |
| Accent | `--color-accent` | `oklch(0.58 0.16 162)` | In-stock, success states |
| Muted | `--color-muted` | `oklch(0.52 0.018 230)` | Secondary labels, placeholders |

Strategy: **Restrained** — tinted neutrals toward cobalt hue 230°, primary ≤10% of surface area except hero CTA zones.

## Typography

- **Bricolage Grotesque** — UI, navigation, headings, labels. Geometric warmth without clinical coldness.
- **Literata** — Product descriptions, long-form prose. Serif trust for reading specs.

Scale ratio ~1.25. Display headings use `text-wrap: balance`. Body max-width 65ch.

## Elevation

Flat-first. Depth via 1px borders (`--color-border`) and surface tone shifts, not drop shadows. Search dropdown and mobile nav use a single soft shadow: `0 8px 32px oklch(0.22 0.025 230 / 0.08)`.

## Components

- **Search bar** — Full-width in header; instant typeahead dropdown; SKU highlighted in monospace-adjacent styling within label font.
- **Product row/card** — Horizontal list on catalog (image + title + SKU + price + stock badge); grid on home featured section.
- **Stock badge** — Pill with text label; green subtle for in-stock, neutral for backorder, muted red for out-of-stock.
- **Category chip** — Surface background, border, no card wrapper.

## Do's and Don'ts

**Do**
- Lead with search on every major page
- Show SKU adjacent to product title in catalog views
- Use primary color only for primary actions
- Keep catalog density high but legible

**Don't**
- Side-stripe accent borders on cards
- Gradient text or glassmorphism panels
- Uppercase tracked eyebrows above every section
- Hide stock status behind color alone
- Nested card-in-card layouts
