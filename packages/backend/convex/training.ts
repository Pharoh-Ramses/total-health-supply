import { v } from "convex/values";

import videos from "../training-videos.json";
import { staffAction } from "./lib/access";
import { presign, TIGRIS_ENDPOINT } from "./lib/tigris";

const digests = new Map(Object.entries(videos));
const PLAYBACK_SECONDS = 15 * 60;

export const playbackUrl = staffAction({
  args: { lessonId: v.string(), method: v.union(v.literal("GET"), v.literal("HEAD")) },
  returns: v.union(v.string(), v.null()),
  handler: async (_ctx, { lessonId, method }) => {
    const digest = digests.get(lessonId);
    if (!digest) return null;

    const bucket = process.env.TIGRIS_TRAINING_BUCKET?.trim();
    const accessKeyId = process.env.TIGRIS_TRAINING_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.TIGRIS_TRAINING_SECRET_ACCESS_KEY?.trim();
    if (!bucket || !accessKeyId || !secretAccessKey) return null;

    const target = { bucket, accessKeyId, secretAccessKey, endpoint: TIGRIS_ENDPOINT };
    return await presign(target, method, `${lessonId}/${digest}.mp4`, PLAYBACK_SECONDS);
  },
});
