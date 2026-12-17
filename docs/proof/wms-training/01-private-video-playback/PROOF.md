# Private WMS video playback

## Provenance

Codex checked application commit `18f8bdd9f0c270a4a02514970a72176c615c6d88` on `wms/tigris-training` on 2026-12-17 UTC. The checks used Bun 1.4.5, Node 26.14.0, Next.js 16.2.9, Vitest 3.2.7 and Chromium 159.

WMS unit tests substitute Clerk and the Convex transport. Backend tests run the actual action in `convex-test` with test identities and example credentials. The two readers accessed the real Tigris objects. The local browser fixture used the WMS player and routing, a simulated Clerk identity, placeholder sidebar destinations and an in-process call to the Convex handler. The signed-out test used the unmodified WMS build with Clerk.

## Claims

The [training storage change](../../../../apps/wms/app/training/README.md#private-video-storage) keeps staff lesson links stable while moving video delivery to Tigris. Both the WMS and Convex check staff access before issuing a temporary playback link. The MP4 bytes match the original recordings and the WMS still serves every transcript.

## Behavior map

| Request | Result |
| --- | --- |
| Signed-out or wrong organization | The WMS challenges or redirects the caller. Convex independently refuses to sign. |
| Staff, known MP4 | A private, uncached 307 points to a 15-minute Tigris URL for that object and HTTP method. |
| Staff, known transcript | The WMS serves WebVTT without requesting a video link. |
| Unknown filename or unavailable signer | 404 for unknown media, 503 for unavailable signing. Neither response contains a playback URL. |
| Anonymous object request | Tigris returns 403. Anyone who has a valid signed link can use it until expiry. |
| Publisher cannot establish bucket privacy | It stops before sending recording data. |

## Receipts

Run from the repository root on the application commit with this proof directory present. Set `q=docs/proof/wms-training/01-private-video-playback`. The storage commands require a Convex login with access to the named deployment. They read the recordings and do not change storage.

| Command | Exit | Observation |
| --- | --- | --- |
| `(cd apps/wms && ../../node_modules/.bin/vitest run app/training --reporter=verbose)` | 0 | [42 checks](checks/wms.txt) cover staff access, redirects, local transcripts, the manifest and offline indexes. |
| `(cd packages/backend && ../../node_modules/.bin/vitest run convex/training.test.ts convex/licenseDocuments.test.ts convex/access.test.ts --reporter=verbose)` | 0 | [19 checks](checks/backend.txt) cover staff refusal, signatures, allowed objects, missing configuration and license isolation. |
| `bun run --cwd apps/wms build && python3 "$q/trace.py"` | 0 | [Server traces](checks/trace.txt) contained all eight WebVTT files and zero training MP4s. |
| `bash "$q/clerk.sh"` with `(cd apps/wms && ../../node_modules/.bin/next start --hostname localhost --port 3299)` running | 0 | [Clerk challenged all three requests](checks/clerk.txt). Neither media request exposed a storage link. |
| `bun packages/backend/scripts/training-media.ts verify inventory` | 0 | [Development inventory](checks/dev-inventory.txt) matched all four digests. |
| `bun packages/backend/scripts/training-media.ts verify orders` | 0 | [Development orders](checks/dev-orders.txt) matched all four digests. |
| `bun packages/backend/scripts/training-media.ts verify inventory --prod` | 0 | [Production inventory](checks/prod-inventory.txt) matched all four digests. |
| `bun packages/backend/scripts/training-media.ts verify orders --prod` | 0 | [Production orders](checks/prod-orders.txt) matched all four digests. |
| `bash "$q/check-publisher.sh"` | 0 | [Simulated public and unreadable policies](checks/publisher.txt) blocked object requests. Reuse of a publicly cacheable video also failed. |

Each storage check verified an unsigned 403, signed HEAD 200, signed range 206, the returned bytes, SHA-256, MP4 content type and private cache policy. The verifier uses 60-second links. The staff action tests check its separate 900-second lifetime.

To compare the manifest against the original Git objects, run this from the repository root with the base commit available. It exits 0 and prints [one match per recording](checks/originals.txt).

```sh
python3 "$q/originals.py"
```

The [supplemental Chromium run](checks/player.txt) checked playback of all eight videos from Tigris, 83 transcript jumps, back and forward navigation and widths from 320 to 1366 pixels. To repeat the staff check after release, open Training, play a lesson in each course and select the last transcript line. Confirm the browser receives the MP4 directly from Tigris and the WebVTT from the WMS. Keep signed URLs out of screenshots and logs.

## Falsification

Run `bash "$q/falsify.sh"`. The script copies the relevant files into a temporary directory, runs the staff test, replaces the staff-only registration with a plain Convex action in that copy and runs the same test again. The [first run passes and the second exits 1](checks/falsification.txt) because the signed-out caller obtains a link. The logs omit the test URL and use relative workspace paths. The script deletes its own temporary copy on exit.

## Open gates

- **INCONCLUSIVE** — A real signed-in Clerk session through the deployed Convex action still needs a check during release. The storage checks exercise real objects and credentials independently of that integration.
- A person must accept the staff authorization change before merge under the [project review rules](../../../agents/proof-review.md).
- Earlier Git commits still contain the previously published example videos. This migration leaves shared history intact.
