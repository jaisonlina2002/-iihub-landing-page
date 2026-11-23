# proxy

The HTTPS proxy (Caddy): certificates and the three host names (site, API, media).

## What is inside

| Name | What it is |
|---|---|
| `Caddyfile` | The proxy configuration: HTTPS for the site, API and media hosts; the site and API hosts both go to the gateway (marked with `X-I2HUB-Site: web` or `api`, which the proxy sets and a client cannot); media links are checked with the API before a file is served. |


_Keep this file current when you add, move or remove files here._
