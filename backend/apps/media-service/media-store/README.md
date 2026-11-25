# media-store

Images people upload (profile photos, covers, logos, post images): storage, signed links, scanning and the media worker.

## What is inside

| Name | What it is |
|---|---|
| `envelope-crypto.ts` | Exports `ENVELOPE_MAGIC`, `ENVELOPE_VERSION`, `DEFAULT_CHUNK_SIZE`, `EnvelopeFormatError`, `createEncryptStream`... |
| `image-processing.ts` | `ImageRejectedError`: `configureSharp()` |
| `image-processor.ts` | The sandbox boundary: `LocalImageProcessor`, `RemoteImageProcessor`, and `createProcessorServer()` (POST /process for images; bounded POST /resume-text delegates to a child process). |
| `key-provider.ts` | `KeyProviderUnavailableError`: `idOf()`, `wrap()`, `unwrap()` |
| `media-assets.service.ts` | Logic for media assets. `MediaAssetsService`: `upload()`, `get()`, `setAltText()`, `remove()`, `resolveOwnedUrl()`, `assetIdFromUrl()`... |
| `media-layout.ts` | The media folder layout. |
| `media-public.controller.ts` | HTTP endpoints under `/media`. |
| `media-store.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `media-store.ts` | `MediaObjectNotFoundError`: `put()`, `read()`, `exists()`, `remove()`, `removeDirectory()`, `listQuarantine()`... |
| `media-url-signer.ts` | `MediaUrlSigner`: `isImageUrl()`, `canonical()`, `sign()`, `verify()` |
| `media-worker.service.ts` | Logic for media worker. `MediaWorkerService`: `onApplicationBootstrap()`, `onModuleDestroy()` |
| `media.controller.ts` | HTTP endpoints under `/api/media/images`. |
| `sharp.ts` | Sharp. |
| `sign-media-urls.interceptor.ts` | Runs around requests (before and after the handler). |

Tests: 5 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/media/images`, `/media`
- **PostgreSQL tables used** (Prisma model names): `mediaAsset`
- **Background work:** `media-worker.service.ts` (runs on a timer inside the process)
- **Uses these modules:** `identity-service`, `post-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


## Scanner outages (2026-11-25)

An unavailable image scanner or processor no longer rejects the upload. The raw
file stays in quarantine, retries continue with backoff, and after three days
the row is `stalled` (not `rejected`). A later scan can still make it ready.

_Keep this file current when you add, move or remove files here._
