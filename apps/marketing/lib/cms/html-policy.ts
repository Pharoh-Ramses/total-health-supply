import { createHash } from "node:crypto";

export type PolicyTransform = {
  blocks: PortableTextBlock[];
  unsupported: string[];
};

type PortableTextBlock = {
  _type: "block";
  _key: string;
  style: "normal" | "h2" | "h3";
  markDefs: Array<{ _key: string; _type: "link"; href: string }>;
  children: Array<{
    _type: "span";
    _key: string;
    text: string;
    marks: string[];
  }>;
  listItem?: "bullet" | "number";
  level?: number;
};

const ENTITY: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#8220": '"',
  "#8221": '"',
  "#8216": "'",
  "#8217": "'",
  "#8211": "-",
  "#8212": "-",
};

export function policyHtmlToPortableText(html: string): PolicyTransform {
  const unsupported = new Set<string>();
  const fragment = extractTextEditor(html) ?? html;
  const decoded = decodeEntities(fragment);
  const blocks: PortableTextBlock[] = [];
  const token = /<\/?([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g;
  let match: RegExpExecArray | null;
  let style: PortableTextBlock["style"] = "normal";
  let listItem: PortableTextBlock["listItem"] | undefined;
  let spans: PortableTextBlock["children"] = [];
  let markDefs: PortableTextBlock["markDefs"] = [];
  const markStack: string[] = [];
  let linkKey: string | null = null;
  let dropped = false;

  const flush = () => {
    const text = spans.map((span) => span.text).join("").replace(/\s+/g, " ").trim();
    if (!text) {
      spans = [];
      markDefs = [];
      return;
    }
    const block: PortableTextBlock = {
      _type: "block",
      _key: blockKey(blocks.length, text),
      style,
      markDefs,
      children: spans,
    };
    if (listItem) {
      block.listItem = listItem;
      block.level = 1;
    }
    blocks.push(block);
    spans = [];
    markDefs = [];
    style = "normal";
    listItem = undefined;
  };

  const pushText = (text: string) => {
    const cleaned = text.replace(/\u00a0/g, " ");
    if (!cleaned) return;
    const marks = markStack.filter(Boolean);
    const previous = spans[spans.length - 1];
    if (previous && sameMarks(previous.marks, marks)) {
      previous.text += cleaned;
      return;
    }
    spans.push({
      _type: "span",
      _key: `s${spans.length}`,
      text: cleaned,
      marks,
    });
  };

  while ((match = token.exec(decoded))) {
    const tag = match[1]?.toLowerCase();
    const rawText = match[3];
    if (rawText) {
      if (!dropped) pushText(rawText);
      continue;
    }
    if (!tag) continue;
    const closing = match[0].startsWith("</");
    if (tag === "script" || tag === "style" || tag === "iframe" || tag === "object") {
      unsupported.add(tag);
      dropped = !closing;
      if (closing) dropped = false;
      continue;
    }
    if (dropped) continue;
    if (tag === "br" || tag === "wbr") {
      if (!closing && tag === "br") pushText("\n");
      continue;
    }
    if (tag === "p" || tag === "div" || tag === "h1" || tag === "h2" || tag === "h3" || tag === "li") {
      if (!closing) {
        flush();
        if (tag === "h1" || tag === "h2") style = "h2";
        else if (tag === "h3") style = "h3";
        else style = "normal";
        if (tag === "li") listItem = "bullet";
      } else {
        const bullet = spans.map((span) => span.text).join("").trimStart();
        if (bullet.startsWith("•") || bullet.startsWith("- ")) {
          listItem = "bullet";
          if (spans[0]) {
            spans[0].text = spans[0].text.replace(/^\s*[•-]\s*/, "");
          }
        }
        flush();
      }
      continue;
    }
    if (tag === "strong" || tag === "b" || tag === "em" || tag === "i") {
      const mark = tag === "em" || tag === "i" ? "em" : "strong";
      if (closing) {
        const index = markStack.lastIndexOf(mark);
        if (index >= 0) markStack.splice(index, 1);
      } else markStack.push(mark);
      continue;
    }
    if (tag === "a") {
      if (!closing) {
        const href = readHref(match[2] ?? "");
        if (!href) {
          unsupported.add("a-without-safe-href");
          continue;
        }
        linkKey = `l${markDefs.length}`;
        markDefs.push({ _key: linkKey, _type: "link", href });
        markStack.push(linkKey);
      } else if (linkKey) {
        const index = markStack.lastIndexOf(linkKey);
        if (index >= 0) markStack.splice(index, 1);
        linkKey = null;
      }
      continue;
    }
    if (tag === "ul" || tag === "ol" || tag === "span" || tag === "section") continue;
    unsupported.add(tag);
  }
  flush();
  return { blocks, unsupported: [...unsupported].sort() };
}

function extractTextEditor(html: string): string | null {
  const start = html.indexOf('data-widget_type="text-editor.default"');
  if (start < 0) return null;
  const container = html.indexOf("elementor-widget-container", start);
  if (container < 0) return null;
  const open = html.indexOf(">", container);
  const close = html.indexOf("</div>", open);
  if (open < 0 || close < 0) return null;
  return html.slice(open + 1, close);
}

function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (entity, body: string) => {
    const named = ENTITY[body] ?? ENTITY[body.toLowerCase()];
    if (named) return named;
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
    }
    if (body.startsWith("#")) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
    }
    return entity;
  });
}

function readHref(attrs: string): string | null {
  const match = attrs.match(/\bhref\s*=\s*"([^"]+)"/i);
  const href = match?.[1]?.trim();
  if (!href) return null;
  if (/^https?:\/\//i.test(href) || href.startsWith("mailto:") || href.startsWith("tel:")) {
    return href;
  }
  return null;
}

function blockKey(index: number, text: string): string {
  const digest = createHash("sha256").update(`${index}:${text}`).digest("hex").slice(0, 12);
  return `b${digest}`;
}

function sameMarks(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((mark, index) => mark === right[index]);
}
