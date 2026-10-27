import Link from "next/link";

export function WmsLogo({
  compact = false,
  onNavigate,
}: {
  compact?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href="/"
      className="inline-flex min-w-0 items-center gap-2.5"
      aria-label="THS WMS"
      onClick={onNavigate}
    >
      <img
        src="/ths-logo.svg"
        alt=""
        aria-hidden="true"
        className={["object-contain", compact ? "size-11" : "size-12"].join(" ")}
      />
      <span className="flex flex-col leading-none">
        <span
          className={[
            "font-display font-semibold tracking-tight text-primary",
            compact ? "text-sm" : "text-lg",
          ].join(" ")}
        >
          THS
        </span>
        <span
          className={[
            "-mt-1 font-display font-medium text-ink-secondary",
            compact ? "text-xs" : "text-sm",
          ].join(" ")}
        >
          WMS
        </span>
      </span>
    </Link>
  );
}
