#!/usr/bin/env bash
# Starts APISIX with infra/gateway/{config,apisix}.yaml in front of a stand-in
# core (the API) and a stand-in web (the website) and checks what the gateway
# must do: routing of both sites, live updates, limits, headers and failover. Needs Docker. Run from the repo root:
#   bash infra/gateway/test/check-gateway.sh
# CI runs it on every change under infra/gateway/.
set -euo pipefail

APISIX_IMAGE="$(grep -oE 'apache/apisix:[^[:space:]"]+' docker-compose.yml | head -1)"
NODE_IMAGE=node:22-alpine
CURL_IMAGE=curlimages/curl:8.11.1
P="gwcheck-$$"
G="http://$P-gateway:9080"
COPIES="core web"
fails=0

cleanup() {
  for n in $COPIES; do docker rm -f "$P-$n" >/dev/null 2>&1 || true; done
  docker rm -f "$P-gateway" >/dev/null 2>&1 || true
  docker network rm "$P" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$P" >/dev/null
for n in $COPIES; do
  port=4000; [ "$n" = web ] && port=3000
  docker run -d --name "$P-$n" --network "$P" --network-alias "$n" -e NAME="$n" -e PORT="$port" \
    -v "$PWD/infra/gateway/test/stub-api.js:/stub.js:ro" "$NODE_IMAGE" node /stub.js >/dev/null
done
docker run -d --name "$P-gateway" --network "$P" \
  -v "$PWD/infra/gateway/config.yaml:/usr/local/apisix/conf/config.yaml:ro" \
  -v "$PWD/infra/gateway/apisix.yaml:/usr/local/apisix/conf/apisix.yaml:ro" "$APISIX_IMAGE" >/dev/null

c() { docker run --rm --network "$P" "$CURL_IMAGE" "$@"; }
code() { c -s -o /dev/null -w '%{http_code}' "$@"; }
node_of() { c -s "$@" | sed -n 's/.*"node":"\([^"]*\)".*/\1/p'; }
body() { docker run --rm --network "$P" --entrypoint sh "$CURL_IMAGE" -c "head -c $1 /dev/zero > /tmp/b && curl -s -o /dev/null -w '%{http_code}' -X POST --data-binary @/tmp/b $G$2"; }
# Which copies answered N requests to a path, as a sorted unique list.
spread() { docker run --rm --network "$P" --entrypoint sh "$CURL_IMAGE" -c "for i in \$(seq $2); do curl -s $3 '$G$1'; echo; done" \
  | sed -n 's/.*"node":"\([^"]*\)".*/\1/p' | sort -u | tr '\n' ' ' | sed 's/ $//'; }
check() { # name, expected, actual
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: expected '$2', got '$3'"; fails=$((fails + 1)); fi
}

# Wait for the gateway and the first healthy check of core and web.
W="X-I2HUB-Site: web"
for _ in $(seq 1 30); do
  [ "$(node_of "$G/api/x")" = "core" ] && [ "$(node_of -H "$W" "$G/")" = "web" ] && break
  sleep 2
done

# Routing: every API path reaches core.
for path in /api/auth/me /api/feed /api/posts/p1 /api/me/post-stats /api/applications /media/verify /api/profile /health; do
  check "$path goes to core" core "$(node_of "$G$path")"
done
# The website host (the proxy marks it X-I2HUB-Site: web): every path to web,
# even paths the API also has. The API host (marked "api") and calls from
# inside the server (no mark) never reach web.
for path in / /feed /profile/someone /api/health /health /socket.io/ /_next/static/x.js; do
  check "website $path goes to web" web "$(node_of -H "$W" "$G$path")"
done
check "API host goes to core"                core "$(node_of -H 'X-I2HUB-Site: api' "$G/api/feed")"
check "website: request over 2 MB refused"   413  "$(docker run --rm --network "$P" --entrypoint sh "$CURL_IMAGE" -c "head -c 3000000 /dev/zero > /tmp/b && curl -s -o /dev/null -w '%{http_code}' -H '$W' -X POST --data-binary @/tmp/b $G/feed")"

check "live updates go to core"                              "core"                "$(spread '/socket.io/?EIO=4&transport=polling' 2 '-H Cookie:i2hub_did=device-a')"
check "live updates: WebSocket upgrade"                      101                   "$(code --max-time 5 -H 'Connection: Upgrade' -H 'Upgrade: websocket'   -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' "$G/socket.io/?EIO=4&transport=websocket")"

# Headers and client IP
headers="$(c -s -D - -o /dev/null "$G/api/feed")"
check "request ID returned"                  yes "$(grep -qi '^x-request-id: .' <<<"$headers" && echo yes || echo no)"
check "no Server header"                     no  "$(grep -qi '^server:' <<<"$headers" && echo yes || echo no)"
check "no X-Powered-By header"               no  "$(grep -qi '^x-powered-by:' <<<"$headers" && echo yes || echo no)"
check "client IP kept, gateway hop added"    yes "$(c -s -H 'X-Forwarded-For: 203.0.113.7' "$G/api/feed" | grep -qE '"xff":"203\.0\.113\.7, [0-9.]+"' && echo yes || echo no)"

# Size limits
check "ordinary request over 2 MB refused"   413 "$(body 3000000 /api/posts)"
check "attachment of 40 MB accepted"         200 "$(body 40000000 /api/posts/p1/attachments)"
check "attachment over 50 MB refused"        413 "$(body 60000000 /api/posts/p1/attachments)"
check "photo of 5 MB accepted"               200 "$(body 5000000 /api/media/images)"
check "resume of 5 MB accepted"              200 "$(body 5000000 /api/profile/resume)"
check "logo of 5 MB accepted"                200 "$(body 5000000 /api/org/logo)"

# Failover: core down, the gateway answers at once with 502 (address known,
# nothing listening) or 503 (name gone from Docker DNS; re-resolved every 5 s,
# config.yaml dns_resolver_valid); core back, traffic flows.
docker stop "$P-core" >/dev/null
down="$(code "$G/api/auth/me")"
case "$down" in 502|503) down=502-or-503 ;; esac
check "core down: gateway answers 502/503"    502-or-503 "$down"
docker start "$P-core" >/dev/null
back=000; for _ in $(seq 1 20); do back="$(code "$G/api/auth/me")"; [ "$back" = 200 ] && break; sleep 2; done
check "core back: traffic flows again"        200 "$back"

# Website down: the API keeps working, the website answers 502/503; back, it flows.
docker stop "$P-web" >/dev/null
wdown="$(code -H "$W" "$G/")"
case "$wdown" in 502|503) wdown=502-or-503 ;; esac
check "web down: website answers 502/503"     502-or-503 "$wdown"
check "web down: API still answers"            200 "$(code "$G/api/auth/me")"
docker start "$P-web" >/dev/null
wback=000; for _ in $(seq 1 20); do wback="$(code -H "$W" "$G/")"; [ "$wback" = 200 ] && break; sleep 2; done
check "web back: website flows again"          200 "$wback"

if [ "$fails" -gt 0 ]; then
  echo "--- APISIX log"; docker logs "$P-gateway" 2>&1 | grep -vE 'new plugins|reloaded|healthcheck' | tail -30
  echo "$fails check(s) failed."; exit 1
fi
echo "All gateway checks passed ($APISIX_IMAGE)."
