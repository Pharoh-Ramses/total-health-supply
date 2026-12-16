function milliseconds(stamp: string) {
  if (!/^\d{2,}:[0-5]\d:[0-5]\d\.\d{3}$/.test(stamp)) throw new Error(`Invalid timestamp ${stamp}`);
  const [hours, minutes, seconds] = stamp.split(":").map(Number);
  return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
}

export function parseTrainingCues(source: string) {
  const [header, ...blocks] = source.trim().split(/\r?\n\r?\n/);
  if (header !== "WEBVTT" || !blocks.length) throw new Error("Missing WebVTT header or cues");
  let previous = 0;
  return blocks.map((block) => {
    const [timing, ...lines] = block.split(/\r?\n/);
    const [start, end, extra] = timing.split(" --> ").map(milliseconds);
    const text = lines.join(" ").trim();
    if (
      extra !== undefined ||
      start !== previous ||
      !Number.isSafeInteger(end) ||
      end - start < 1000 ||
      !text
    ) {
      throw new Error(`Invalid or discontinuous cue at ${timing}`);
    }
    previous = end;
    return { text, start, end };
  });
}
