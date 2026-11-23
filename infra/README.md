# infra

Everything that runs or sets up servers: compose files, the HTTPS proxy, the API gateway, server scripts, and (later) Kubernetes and monitoring.

## What is inside

| Name | What it is |
|---|---|
| `compose/` | Docker Compose files that run on servers: the Hostinger staging stack and the example of its settings file. |
| `gateway/` | The API gateway (Apache APISIX): routes, limits and health checks for every API request. |
| `proxy/` | The HTTPS proxy (Caddy): certificates and the three host names (site, API, media). |
| `server/` | Scripts that set up and operate the Hostinger staging server: deploy, access roles, CI runner, pinned host key. |


_Keep this file current when you add, move or remove files here._
