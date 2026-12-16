import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { courses } from "../app/training/lessons";
import { parseTrainingCues } from "./training-cues";

const [courseId, voiceId] = process.argv.slice(2);
const course = courses.find(({ id }) => id === courseId);
if (!course || !voiceId) {
  throw new Error(
    "Usage: bun scripts/narrate-training.ts <course-id> <xAI-voice-id>",
  );
}
const key = process.env.XAI_API_KEY?.trim();
if (!key) throw new Error("Set XAI_API_KEY for the narration process.");

const root = path.resolve(import.meta.dirname, "../../..");
const directory = path.join(root, "docs", course.id + "-training");
const cache = path.join(root, ".scratch", "training-voice");
const sampleRate = 24000;
const bytesPerMs = (sampleRate * 2) / 1000;
const pcm = ["-f", "s16le", "-ar", String(sampleRate), "-ac", "1"];

async function speech(text: string) {
  const body = JSON.stringify({
    voice_id: voiceId,
    language: "en",
    text: text.replaceAll(/\bSKU\b/g, "skew").replaceAll(/\bWMS\b/g, "W M S"),
    output_format: { codec: "wav", sample_rate: sampleRate },
  });
  const file = path.join(
    cache,
    createHash("sha256").update(body).digest("hex") + ".pcm",
  );
  if (existsSync(file)) return readFileSync(file);

  const response = await fetch("https://api.x.ai/v1/tts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body,
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok)
    throw new Error(`Grok Voice failed with HTTP ${response.status}`);
  const wav = Buffer.from(await response.arrayBuffer());
  // Grok streams PCM with a placeholder length even after the response ends.
  if (
    wav.length >= 44 &&
    wav.toString("ascii", 0, 4) === "RIFF" &&
    wav.toString("ascii", 8, 12) === "WAVE" &&
    wav.toString("ascii", 36, 40) === "data" &&
    wav.readUInt32LE(40) === 0x7fffffff
  ) {
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.writeUInt32LE(wav.length - 44, 40);
  }
  const samples = execFileSync(
    "ffmpeg",
    ["-v", "error", "-xerror", "-f", "wav", "-i", "pipe:0", ...pcm, "pipe:1"],
    {
      input: wav,
      maxBuffer: 8 * 1024 * 1024,
    },
  );
  if (samples.length < 500 * bytesPerMs || !samples.some((b) => b !== 0)) {
    throw new Error(`Missing speech for "${text}"`);
  }
  writeFileSync(file, samples);
  return samples;
}

mkdirSync(cache, { recursive: true });
const output = mkdtempSync(path.join(cache, "render-"));
try {
  for (const { id } of course.lessons) {
    const source = path.join(directory, id + ".mp4");
    const cues = parseTrainingCues(
      readFileSync(path.join(directory, id + ".vtt"), "utf8"),
    );
    const duration = Number(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=duration",
        "-of",
        "csv=p=0",
        source,
      ]),
    );
    const end = cues[cues.length - 1].end;
    if (!Number.isFinite(duration) || Math.abs(duration * 1000 - end) > 60) {
      throw new Error(`Transcript and video lengths disagree for ${id}`);
    }
    const track = Buffer.alloc(end * bytesPerMs);
    for (const cue of cues) {
      console.log(id, cue.start, cue.text);
      const raw = await speech(cue.text);
      const speed = raw.length / ((cue.end - cue.start - 450) * bytesPerMs);
      if (speed > 1.3)
        throw new Error(`Speech too long for ${id} at ${cue.start}ms`);
      const clip =
        speed <= 1
          ? raw
          : execFileSync(
              "ffmpeg",
              [
                "-v",
                "error",
                ...pcm,
                "-i",
                "pipe:0",
                "-af",
                `atempo=${speed}`,
                ...pcm,
                "pipe:1",
              ],
              { input: raw, maxBuffer: 8 * 1024 * 1024 },
            );
      const offset = (cue.start + 200) * bytesPerMs;
      if (offset + clip.length > cue.end * bytesPerMs)
        throw new Error("Speech exceeds cue");
      clip.copy(track, offset);
    }
    execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-xerror",
        "-i",
        source,
        ...pcm,
        "-i",
        "pipe:0",
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-af",
        "loudnorm=I=-16:TP=-1.5:LRA=8",
        "-ar",
        "48000",
        "-c:a",
        "aac",
        "-b:a",
        "112k",
        "-movflags",
        "+faststart",
        "-metadata",
        `comment=Grok Voice / ${voiceId}`,
        path.join(output, id + ".mp4"),
      ],
      { input: track },
    );
  }
  for (const { id } of course.lessons) {
    const file = id + ".mp4";
    renameSync(path.join(output, file), path.join(directory, file));
  }
} finally {
  rmSync(output, { recursive: true, force: true });
}
