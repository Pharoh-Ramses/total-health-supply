# Add a WMS training course

1. Walk through the workflow with sample orders and stock. Check the resulting records before recording each step. Keep live customer details, payment identifiers, and shipping accounts out of the recording.
2. Add a course to [lessons.ts](lessons.ts). Use a short lowercase course ID and at least one lesson. The first lesson opens when staff choose the course.
3. Give each lesson a unique ID across all courses. Keep existing IDs stable because bookmarks and video URLs use them.
4. Put the video and English transcript in `docs/<course-id>-training/` at the repository root. Name them `<lesson-id>.mp4` and `<lesson-id>.vtt`. Use H.264 video, AAC audio, and visible captions. The player uses the WebVTT track for the clickable transcript.
5. Set `seconds` to the MP4 duration. Link to `https://wms.totalhealth.supply/training?lesson=<lesson-id>` in the [staff guide](../../../../docs/wms-staff-workflow.md).
6. Publish the videos to Tigris using the steps below. Commit the updated video manifest, course catalog, offline index and transcripts together. Git ignores the local MP4s.
7. Run `bun run --cwd apps/wms test` and `bun run --cwd apps/wms build` from the repository root. Open the course as staff, play each lesson, and jump to the last step.

## Private video storage

Tigris stores the MP4s in the private `ths-training` bucket. Each key contains the lesson ID and the SHA-256 hash of the video. The [manifest](../../../../packages/backend/training-videos.json) selects one version per lesson. Restoring the previous manifest and matching captions rolls back a recording.

The WMS checks staff access for every media request. Convex checks staff membership before signing a link for a catalogued video. The browser follows the redirect to Tigris. Anyone with the signed link can use it for up to 15 minutes, so share the WMS lesson link. The WMS serves the transcripts directly.

Configure `TIGRIS_TRAINING_BUCKET`, `TIGRIS_TRAINING_ACCESS_KEY_ID` and `TIGRIS_TRAINING_SECRET_ACCESS_KEY` in each Convex deployment. Use separate Tigris keys with default permissions disabled and only the ReadOnly role on the training bucket. Keep license document settings separate.

## Download or publish recordings

Run these commands from the repository root. Use `pull` before editing an existing course or building an offline ZIP. It reads the development Convex settings, checks each file against the manifest and refuses to replace a modified MP4. Move any local edits aside before pulling.

```sh
bun packages/backend/scripts/training-media.ts pull inventory
bun packages/backend/scripts/training-media.ts pull orders
```

To publish, set the three training variables in the publisher's local shell with a key that can check bucket privacy (`GetBucketPolicyStatus`) and read and write objects in the training bucket. Keep that key out of the app and Convex. Run `publish` for the changed course, then verify both readers. For example, to replace an order recording, put the new MP4 alongside the other order videos and run

```sh
bun packages/backend/scripts/training-media.ts publish orders
bun packages/backend/scripts/training-media.ts verify orders
bun packages/backend/scripts/training-media.ts verify orders --prod
```

Publishing checks that the bucket is private before uploading. It reuses matching objects and updates the manifest only after the whole course passes verification. Verification downloads the videos, checks their hashes and cache settings, confirms that anonymous reads fail and tests signed metadata and byte ranges for seeking.

The production pipeline builds the WMS and then pushes the Convex functions before the new site goes live. For separate releases, deploy the Convex changes before making the new WMS version available to staff.

## Record a scenario

Open with a question a customer or teammate might ask. Give the learner a moment to decide what to do, show the action in the WMS, then check the result together. For example, Maya asks for three boxes of gloves. The order takes all three, but only two are reserved. Close by telling her what the warehouse is waiting for.

The Northside Clinic lessons use Grok Voice with Ara (`ara`). Record the whole lesson in one take so the narrator can carry a thought across screen changes. Send only the fictional dialogue. Use the [xAI speech timestamps](https://docs.x.ai/developers/model-capabilities/audio/text-to-speech) to time the screen actions, captions and transcript links.

## Replace audio while keeping the existing video timing

Install FFmpeg and FFprobe. Set `XAI_API_KEY` in your local shell for the recording session. The WMS does not need this key at runtime.

Use one WebVTT cue per step, with no cue identifiers or styling. Start at zero, use contiguous cues of at least one second, and end at the final video frame. Check the script against the visible captions before you generate speech.

Run the command for the course you want to narrate from the repository root.

```sh
bun apps/wms/scripts/narrate-training.ts inventory ara
bun apps/wms/scripts/narrate-training.ts orders ara
```

The script sends each caption to [xAI text to speech](https://docs.x.ai/developers/model-capabilities/audio/text-to-speech). It caches clips in `.scratch/training-voice/` for retries. It fits speech to each cue and copies the original video stream. If speech needs more than a 30% speed increase, adjust the timing or shorten the step and update its visible caption.

The script replaces the course MP4s after all lessons render. Review the audio, check transcript seeking, and rebuild any offline copies before sharing them.

## Package the offline guides

Each course can include a standalone `index.html` alongside its videos. This lets staff read the transcript and jump to a step without a server. If you change a script or timing, update the matching lines and step buttons in that file. The WMS tests compare the offline links, durations, timestamps and text with the course catalog and WebVTT files.

Run these commands from the repository root with Info-ZIP installed. Unzip the result and open `index.html` to check playback before sharing it with staff.

```sh
mkdir -p artifacts
zip -j -FS artifacts/THS-inventory-training.zip docs/inventory-training/index.html docs/inventory-training/*.mp4 docs/inventory-training/*.vtt
zip -j -FS artifacts/THS-order-training.zip docs/orders-training/index.html docs/orders-training/*.mp4 docs/orders-training/*.vtt
```
