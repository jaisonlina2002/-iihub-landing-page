# scripts

Developer and build scripts for the backend (dependency sync, data downloads, checks). Not part of the running API.

## What is inside

| Name | What it is |
|---|---|
| `geoip-fetch.mjs` | Downloads the DB-IP "IP to City Lite" database (CC BY 4.0) to ./geoip, for a local run of Active sessions with cities: `npm run geoip:fetch`, then set GEOIP_DB_PATH=./geo |
| `sync-deps.mjs` | Keeps the container's node_modules in step with package-lock.json. |


_Keep this file current when you add, move or remove files here._
