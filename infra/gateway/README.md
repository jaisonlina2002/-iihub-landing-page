# Gateway (Apache APISIX)

Every request to the website and to the API passes through APISIX:

```
Browser → proxy (Caddy, HTTPS) → gateway (APISIX) ─┬─ website host → web (Next.js)
                                                   └─ API host     → core (the API)
```

The proxy marks each request with the host it came for, `X-I2HUB-Site: web` or
`api`, replacing anything a client sent; the gateway routes `web` to the
website and everything else to core. Calls from inside the server (no mark) go
to core.

`async` runs the background work and gets no traffic from the gateway. Both
run the same backend image (APP_ROLE decides the role). To add copies of core
later, list them under `nodes` in `apisix.yaml` (round robin, health checks,
failover and sticky live updates are already set up). Public paths never change.

## Files

| File | What it is |
|---|---|
| `config.yaml` | APISIX node settings: standalone (no etcd, no Admin API), port 9080, 52 MB body ceiling, 2 workers, plugin list |
| `apisix.yaml` | Routes and upstreams. Must end with `#END`. APISIX reloads it on change, no restart needed |
| `test/check-gateway.sh` | Starts APISIX with these files in front of a stand-in core and checks routing, live updates, limits, headers and failover. CI runs it when anything here changes |

## What the gateway does today

| Route | Paths | Rules |
|---|---|---|
| `web` | every path, when `X-I2HUB-Site: web` (the website host) | Up to 2 MB; web checked by TCP every 5 s |
| `socket-io` | `/socket.io/*` | WebSocket, 1-hour reads; with several core copies, the same copy per browser (`i2hub_did` cookie) |
| `uploads` | `POST` post attachments, photos, resume, logo | Up to 50 MB, 5-minute timeouts |
| `health` | `/health` | |
| `core` | everything else on the API host | Up to 2 MB |

Core is checked on `/health` every 5 seconds; a copy that fails, or answers
502/503/504, is taken out and put back when healthy. A request that could not
reach a copy at all is tried once on another one (never a POST that reached it).

On every route: an `X-Request-ID` (sent back to the browser and in the access
log), and no `Server` / `X-Powered-By` headers.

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
