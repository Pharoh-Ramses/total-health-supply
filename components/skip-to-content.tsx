export function SkipToContent() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[calc(var(--z-modal)+1)] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2.5 focus:font-display focus:text-sm focus:font-medium focus:text-bg focus:shadow-dropdown"
    >
      Skip to main content
    </a>
  );
}
