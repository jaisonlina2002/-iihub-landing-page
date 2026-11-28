#!/usr/bin/env bash
# Starts APISIX with infra/gateway/{config,apisix}.yaml in front of stand-in
# core and content (the API) and a stand-in web (the website) and checks what the gateway
# must do: routing of both sites, live updates, limits, headers and failover. Needs Docker. Run from the repo root:
#   bash infra/gateway/test/check-gateway.sh
# CI runs it on every change under infra/gateway/.
set -euo pipefail

APISIX_IMAGE="$(grep -oE 'apache/apisix:[^[:space:]"]+' docker-compose.yml | head -1)"
NODE_IMAGE=node:22-alpine
CURL_IMAGE=curlimages/curl:8.11.1
P="gwcheck-$$"
G="http://$P-gateway:9080"
COPIES="core content web"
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

# Wait for the gateway and the first healthy check of core, content and web.
W="X-I2HUB-Site: web"
for _ in $(seq 1 30); do
  [ "$(node_of "$G/api/x")" = "core" ] && [ "$(node_of "$G/api/feed")" = "content" ] \
    && [ "$(node_of -H "$W" "$G/")" = "web" ] && break
  sleep 2
done

# Routing: the post side reaches content, everything else core.
for path in /api/posts /api/posts/p1 /api/feed /api/feed/p1/comments /api/me/post-stats /api/applications \
            /api/applications/a1 /api/documents/download /api/document-access/requests /api/nda/requests /api/media/x; do
  check "$path goes to content" content "$(node_of "$G$path")"
done
for path in /api/auth/me /api/profile /api/orgs /api/notifications /api/messaging /api/platform/x /media/verify /health; do
  check "$path goes to core" core "$(node_of "$G$path")"
done
check "attachment upload goes to content"    content "$(node_of -X POST "$G/api/posts/p1/attachments")"
check "picture upload goes to content"       content "$(node_of -X POST "$G/api/media/images")"
check "resume upload goes to core"           core    "$(node_of -X POST "$G/api/profile/resume")"
check "logo upload goes to core"             core    "$(node_of -X POST "$G/api/org/logo")"
# The website host (the proxy marks it X-I2HUB-Site: web): every path to web,
# even paths the API also has. The API host (marked "api") and calls from
# inside the server (no mark) never reach web.
for path in / /feed /profile/someone /api/health /health /socket.io/ /_next/static/x.js /api/feed /api/posts/p1; do
  check "website $path goes to web" web "$(node_of -H "$W" "$G$path")"
done
check "API host: feed goes to content"       content "$(node_of -H 'X-I2HUB-Site: api' "$G/api/feed")"
check "API host: profile goes to core"       core    "$(node_of -H 'X-I2HUB-Site: api' "$G/api/profile")"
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

# Content down: the post side answers 502/503, sign-in and profiles keep working.
docker stop "$P-content" >/dev/null
cdown="$(code "$G/api/feed")"
case "$cdown" in 502|503) cdown=502-or-503 ;; esac
check "content down: feed answers 502/503"    502-or-503 "$cdown"
check "content down: core still answers"       200 "$(code "$G/api/auth/me")"
docker start "$P-content" >/dev/null
cback=000; for _ in $(seq 1 20); do cback="$(code "$G/api/feed")"; [ "$cback" = 200 ] && break; sleep 2; done
check "content back: feed flows again"         200 "$cback"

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
