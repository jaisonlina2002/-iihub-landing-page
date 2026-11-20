# test

A self-contained check of the gateway: starts APISIX in front of a stand-in API and tests routing, limits, WebSocket and failover. CI runs it.

## What is inside

| Name | What it is |
|---|---|
| `check-gateway.sh` | Starts APISIX with infra/gateway/{config,apisix}.yaml in front of a stand-in API and checks what the gateway must do. |
| `stub-api.js` | A stand-in for the API, used only by check-gateway.sh: answers every request with what arrived (path, size, forwarded-for, request ID) and accepts a WebSocket upgrade, so |


_Keep this file current when you add, move or remove files here._
