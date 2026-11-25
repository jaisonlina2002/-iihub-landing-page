# media-processor

Entry point of the processor container: opens untrusted uploads in a sandbox with no database and no internet. It decodes and re-encodes images (POST /process) and reads the text of resumes (POST /resume-text).

Resume uploads reserve one of the shared queue slots before reading. Reading
times out after 10 seconds, queue waits are limited to 5 seconds, and a
separate child is killed after 20 seconds. The child receives only NODE_ENV,
has a 256 MB V8 heap limit, and returns at most 512 KiB of extracted text.
The heap cap does not bound native allocations; the processor container's
memory limit is a separate shared backstop. Development's local extractor does
not use the child. These limits have not been load-tested.

## What is inside

| Name | What it is |
|---|---|
| `main.ts` | Entry point of the media processor container (docker-compose: media-processor). |
| `resume-child.ts` | Child-process entry point for untrusted resume inspection and extraction. |
| `resume-process.ts` | Starts a bounded resume child without inherited credentials and validates its response. |
| `resume-process.fixture.cjs` | Synthetic child used to test process limits and environment isolation. |
| `resume-process.test-loader.cjs` | Loads the TypeScript child in isolated unit tests. |

## Facts

- **Uses these modules:** `media-store`


_Keep this file current when you add, move or remove files here._
