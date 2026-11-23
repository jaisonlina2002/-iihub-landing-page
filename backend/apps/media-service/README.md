# media-service

Media service: uploaded images (storage, signed links, scanning, the image worker), the checks every upload must pass, and the start file of the image sandbox container.

## What is inside

| Name | What it is |
|---|---|
| `media/` | Checks every upload must pass before it is accepted: file type, size, zip contents, dangerous names. |
| `media-processor/` | Entry point of the processor container: decodes and re-encodes uploaded images in a sandbox with no database and no internet. |
| `media-store/` | Images people upload (profile photos, covers, logos, post images): storage, signed links, scanning and the media worker. |


_Keep this file current when you add, move or remove files here._
