# media-processor

Entry point of the processor container: opens untrusted uploads in a sandbox with no database and no internet. It decodes and re-encodes images (POST /process) and reads the text of resumes (POST /resume-text).

## What is inside

| Name | What it is |
|---|---|
| `main.ts` | Entry point of the media processor container (docker-compose: media-processor). |

## Facts

- **Uses these modules:** `media-store`


_Keep this file current when you add, move or remove files here._
