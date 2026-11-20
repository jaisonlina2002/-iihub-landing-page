# API gateway (Apache APISIX)

Every request to the API host passes through APISIX:

```
Browser → proxy (Caddy, HTTPS) → gateway (APISIX) → core (the API)
```

Today all paths go to the one API. When a container is split out (core,
content, async, search), only its `upstreams` entry and the paths that point at
it change in `apisix.yaml`. Public paths never change.

## Files

| File | What it is |
|---|---|
| `config.yaml` | APISIX node settings: standalone (no etcd, no Admin API), port 9080, 52 MB body ceiling, 2 workers, plugin list |
| `apisix.yaml` | Routes and upstreams. Must end with `#END`. APISIX reloads it on change, no restart needed |
| `test/check-gateway.sh` | Starts APISIX with these files in front of a stand-in API and checks it. CI runs it when anything here changes |

## What the gateway does today

| Route | Paths | Rules |
|---|---|---|
| `socket-io` | `/socket.io/*` | WebSocket, 1-hour reads (live updates) |
| `uploads` | `POST` attachments, photos, resume, logo | Up to 50 MB, 5-minute timeouts |
| `health` | `/health` | |
| `api` | everything else | Up to 2 MB |

On every route: an `X-Request-ID` (sent back to the browser and in the access
log), and no `Server` / `X-Powered-By` headers. The API is checked on `/health`
every 5 seconds; a copy that fails is taken out and put back when healthy.

Session checks, CORS and rate limits stay in the API for now.

## Client IP

APISIX adds Caddy's address to `X-Forwarded-For`, so the API sees two proxy
hops. Staging sets `TRUST_PROXY=2` on the API (Caddy, then APISIX); locally the
Docker web goes through APISIX only, so `TRUST_PROXY=1`.

## Run it

- Local stack: `docker compose up -d`. The gateway is on http://localhost:8080;
  the Docker web (:3100) calls the API through it. The API is still reachable
  directly on :4100.
- Checks: `bash infra/gateway/test/check-gateway.sh` (needs Docker).

## Change a route

1. Edit `apisix.yaml`; keep `#END` as the last line.
2. Run the checks, and add one for a new rule.
3. Pull request. CI runs the gateway checks.
