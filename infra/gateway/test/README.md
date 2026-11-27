# test

A self-contained check of the gateway: starts APISIX in front of a stand-in API and tests routing, limits, WebSocket and failover. CI runs it.

## What is inside

| Name | What it is |
|---|---|
| `check-gateway.sh` | Starts APISIX with infra/gateway/{config,apisix}.yaml in front of stand-in core and content (the API) and checks what the gateway must do: routing, live updates, limits, headers an |
| `stub-api.js` | A stand-in for one backend copy, used only by check-gateway.sh: answers every request with its own name (NAME) and what arrived (path, size, forwarded-for, request ID), a |


_Keep this file current when you add, move or remove files here._
