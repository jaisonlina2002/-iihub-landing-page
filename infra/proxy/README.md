# proxy

The HTTPS proxy (Caddy): certificates and the three host names (site, API, media).

## What is inside

| Name | What it is |
|---|---|
| `Caddyfile` | The proxy configuration: HTTPS for the site, API and media hosts; the API host goes to the gateway; media links are checked with the API before a file is served. |


_Keep this file current when you add, move or remove files here._
