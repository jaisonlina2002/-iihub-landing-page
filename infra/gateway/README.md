# API gateway (Apache APISIX)

Every request to the API host passes through APISIX:

```
Browser → proxy (Caddy, HTTPS) → gateway (APISIX) ─┬─ core-1, core-2       sign-in, accounts, profiles,
                                                   │                       organisations, network, live updates
                                                   └─ content-1, content-2 posts, feed, media, applications, wallet
```

The fifth backend container, `async`, runs the background work and gets no
traffic from the gateway. All backend containers run the same code (APP_ROLE
decides the role), so a path in the wrong group still works: the split is about
capacity and isolation. Public paths never change.

## Files

| File | What it is |
|---|---|
| `config.yaml` | APISIX node settings: standalone (no etcd, no Admin API), port 9080, 52 MB body ceiling, 2 workers, plugin list |
| `apisix.yaml` | Routes and upstreams. Must end with `#END`. APISIX reloads it on change, no restart needed |
| `test/check-gateway.sh` | Starts APISIX with these files in front of four stand-in copies (core-1/2, content-1/2) and checks routing, balancing, sticky live updates, limits and failover. CI runs it when anything here changes |

## What the gateway does today

| Route | Paths | Goes to | Rules |
|---|---|---|---|
| `socket-io` | `/socket.io/*` | core (same copy per browser, by the `i2hub_did` cookie) | WebSocket, 1-hour reads |
| `uploads-content` | `POST` post attachments, photos | content | Up to 50 MB, 5-minute timeouts |
| `uploads-core` | `POST` resume, logo | core | Up to 50 MB, 5-minute timeouts |
| `health` | `/health` | core | |
| `content` | `/api/posts`, `/api/feed`, `/api/me`, `/api/documents`, `/api/document-access`, `/api/nda`, `/api/media`, `/media`, `/api/applications` | content | Up to 2 MB |
| `core` | everything else | core | Up to 2 MB |

Two copies of each group share the traffic (round robin). A copy that fails its
`/health` check (every 5 seconds) or answers 502/503/504 is taken out and put
back when healthy; a request that could not reach a copy at all is tried once
on the other one (never a POST that reached a copy).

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
