export const SQUARE_RECEIPT_NOTE_PREFIX = "Square receipt:";

export function formatSquareReceiptNote(receiptUrl: string): string {
  return `${SQUARE_RECEIPT_NOTE_PREFIX} ${receiptUrl}`;
}

export type ParsedOrderNote = {
  text: string | null;
  receiptUrl: string | null;
};

function toHttpUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

export function parseOrderNote(note: string): ParsedOrderNote {
  const match = note.match(/Square receipt:\s*(\S+)/i);
  if (!match || match.index === undefined) {
    const text = note.trim();
    return { text: text.length > 0 ? text : null, receiptUrl: null };
  }

  const receiptUrl = toHttpUrl(match[1]);
  if (!receiptUrl) {
    const text = note.trim();
    return { text: text.length > 0 ? text : null, receiptUrl: null };
  }

  const remainder = `${note.slice(0, match.index)}${note.slice(
    match.index + match[0].length,
  )}`.trim();

  return {
    text: remainder.length > 0 ? remainder : null,
    receiptUrl,
  };
}
