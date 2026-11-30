import { cn, stripHtml } from "@/lib/utils";

const COMPACT_TEXT_LIMIT = 220;

function wrapTables(html: string): string {
  return html
    .replace(/<table\b/gi, '<div class="prose-table"><table')
    .replace(/<\/table>/gi, "</table></div>");
}

export function ProductDescription({
  html,
  className,
}: {
  html: string;
  className?: string;
}) {
  const compact =
    stripHtml(html).length <= COMPACT_TEXT_LIMIT &&
    !/<(table|h[1-6]|blockquote)\b/i.test(html);

  return (
    <div
      className={cn("prose-product text-pretty text-ink-secondary", className)}
      data-density={compact ? "compact" : undefined}
      dangerouslySetInnerHTML={{ __html: wrapTables(html) }}
    />
  );
}
