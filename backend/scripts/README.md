# scripts

Developer and build scripts for the backend (dependency sync, data downloads, checks). Not part of the running API.

## What is inside

| Name | What it is |
|---|---|
| `geoip-fetch.mjs` | Downloads the DB-IP "IP to City Lite" database (CC BY 4.0) to ./geoip, for a local run of Active sessions with cities: `npm run geoip:fetch`, then set GEOIP_DB_PATH=./geo |
| `sync-deps.mjs` | Keeps the container's node_modules in step with package-lock.json. |
| `diagnose-pdf-markers.ts` | Locally reports only matching resume PDF guard labels. From `backend`, run `TS_NODE_COMPILER_OPTIONS='{"rootDir":"."}' node -r ts-node/register/transpile-only scripts/diagnose-pdf-markers.ts "/path/to/resume.pdf"`. It reads at most 5 MB, never writes the file or its contents, and an empty output means no raw marker matched. Use `-` to read standard input. A match does not establish whether it is active content, and this tool does not validate PDF safety. |


_Keep this file current when you add, move or remove files here._
