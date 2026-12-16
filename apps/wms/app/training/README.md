# Add a WMS training course

1. Walk through the workflow with sample orders and stock. Check the resulting records before recording each step. Keep live customer details, payment identifiers, and shipping accounts out of the recording.
2. Add a course to [lessons.ts](lessons.ts). Use a short lowercase course ID and at least one lesson. The first lesson opens when staff choose the course.
3. Give each lesson a unique ID across all courses. Keep existing IDs stable because bookmarks and video URLs use them.
4. Put the video and English transcript in `docs/<course-id>-training/` at the repository root. Name them `<lesson-id>.mp4` and `<lesson-id>.vtt`. Use H.264 video, AAC audio, and visible captions. The player uses the WebVTT track for the clickable transcript.
5. Set `seconds` to the MP4 duration. Link the lesson in the [staff guide](../../../../docs/wms-staff-workflow.md).
6. Run `bun run --cwd apps/wms test` and `bun run --cwd apps/wms build` from the repository root. Open the course as staff, play each lesson, and jump to the last step. Check that the staff-only media route serves the files after the build.

## Replace narration with Grok Voice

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
