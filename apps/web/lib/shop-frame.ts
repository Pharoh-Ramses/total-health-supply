const contentBoxPx = 223;
const asideBorderPx = 1;

const insets = [
  { px: 16, className: "px-4", track: null },
  { px: 24, className: "sm:px-6", track: "lg:grid-cols-[272px_minmax(0,1fr)]" },
  { px: 32, className: "xl:px-8", track: "xl:grid-cols-[288px_minmax(0,1fr)]" },
] as const;

for (const step of insets) {
  if (step.track === null) continue;
  const trackPx = contentBoxPx + step.px * 2 + asideBorderPx;
  if (!step.track.includes(`${trackPx}px`)) {
    throw new Error(`sidebar track ${step.track} is not ${trackPx}px`);
  }
}

const padding = insets.map((step) => step.className).join(" ");

export const shopFrame = `mx-auto w-full max-w-[1920px] ${padding}`;
export const accountBand = `w-full ${padding}`;

export const accountShellGrid = `grid w-full ${insets
  .flatMap((step) => (step.track === null ? [] : [step.track]))
  .join(" ")}`;

export function isAccountWorkspace(pathname: string | null): boolean {
  if (pathname === null) return false;
  return pathname === "/account" || pathname.startsWith("/account/");
}
