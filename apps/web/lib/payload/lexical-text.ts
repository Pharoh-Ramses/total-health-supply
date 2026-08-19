export function createLexicalParagraph(text: string) {
  return {
    root: {
      children: [
        {
          children: [
            {
              detail: 0,
              format: 0,
              mode: "normal",
              style: "",
              text,
              type: "text",
              version: 1,
            },
          ],
          direction: "ltr",
          format: "",
          indent: 0,
          type: "paragraph",
          version: 1,
        },
      ],
      direction: "ltr",
      format: "",
      indent: 0,
      type: "root",
      version: 1,
    },
  };
}

export function lexicalToPlainText(value: unknown): string {
  if (!value || typeof value !== "object") {
    return "";
  }

  const node = value as Record<string, unknown>;

  if (typeof node.text === "string") {
    return node.text;
  }

  const children = Array.isArray(node.children)
    ? node.children
    : typeof node.root === "object" &&
        node.root !== null &&
        Array.isArray((node.root as Record<string, unknown>).children)
      ? ((node.root as Record<string, unknown>).children as unknown[])
      : [];

  return children
    .map((child) => lexicalToPlainText(child))
    .join("")
    .trim();
}
