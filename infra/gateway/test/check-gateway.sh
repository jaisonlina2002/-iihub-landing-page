#!/usr/bin/env bash
# Starts APISIX with infra/gateway/{config,apisix}.yaml in front of a stand-in
# API and checks what the gateway must do. Needs Docker. Run from the repo root:
#   bash infra/gateway/test/check-gateway.sh
# CI runs it on every change under infra/gateway/.
set -euo pipefail

APISIX_IMAGE="$(grep -oE 'apache/apisix:[^[:space:]"]+' docker-compose.yml | head -1)"
NODE_IMAGE=node:22-alpine
CURL_IMAGE=curlimages/curl:8.11.1
P="gwcheck-$$"
G="http://$P-apisix:9080"
fails=0

cleanup() { docker rm -f "$P-api" "$P-apisix" >/dev/null 2>&1 || true; docker network rm "$P" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker network create "$P" >/dev/null
docker run -d --name "$P-api" --network "$P" --network-alias identity-access \
  -v "$PWD/infra/gateway/test/stub-api.js:/stub.js:ro" "$NODE_IMAGE" node /stub.js >/dev/null
docker run -d --name "$P-apisix" --network "$P" \
  -v "$PWD/infra/gateway/config.yaml:/usr/local/apisix/conf/config.yaml:ro" \
  -v "$PWD/infra/gateway/apisix.yaml:/usr/local/apisix/conf/apisix.yaml:ro" "$APISIX_IMAGE" >/dev/null

c() { docker run --rm --network "$P" "$CURL_IMAGE" "$@"; }
# Wait for the gateway and the first healthy check of the API.
for _ in $(seq 1 30); do
  [ "$(c -s -o /dev/null -w '%{http_code}' "$G/health" 2>/dev/null || true)" = "200" ] && break
  sleep 2
done

check() { # name, expected, actual
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: expected '$2', got '$3'"; fails=$((fails + 1)); fi
}
code() { c -s -o /dev/null -w '%{http_code}' "$@"; }
body() { docker run --rm --network "$P" --entrypoint sh "$CURL_IMAGE" -c "head -c $1 /dev/zero > /tmp/b && curl -s -o /dev/null -w '%{http_code}' -X POST --data-binary @/tmp/b $G$2"; }

check "health answers"                       200 "$(code "$G/health")"
headers="$(c -s -D - -o /dev/null "$G/api/feed")"
check "request ID returned"                  yes "$(grep -qi '^x-request-id: .' <<<"$headers" && echo yes || echo no)"
check "no Server header"                     no  "$(grep -qi '^server:' <<<"$headers" && echo yes || echo no)"
check "no X-Powered-By header"               no  "$(grep -qi '^x-powered-by:' <<<"$headers" && echo yes || echo no)"
check "client IP kept, gateway hop added"    yes "$(c -s -H 'X-Forwarded-For: 203.0.113.7' "$G/api/feed" | grep -qE '"xff":"203\.0\.113\.7, [0-9.]+"' && echo yes || echo no)"
check "ordinary request over 2 MB refused"   413 "$(body 3000000 /api/posts)"
check "attachment of 40 MB accepted"         200 "$(body 40000000 /api/posts/p1/attachments)"
check "attachment over 50 MB refused"        413 "$(body 60000000 /api/posts/p1/attachments)"
check "resume of 5 MB accepted"              200 "$(body 5000000 /api/profile/resume)"
check "photo of 5 MB accepted"               200 "$(body 5000000 /api/media/images)"
check "logo of 5 MB accepted"                200 "$(body 5000000 /api/org/logo)"
check "live updates: WebSocket upgrade"      101 "$(code --max-time 5 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' "$G/socket.io/?EIO=4&transport=websocket")"
check "media routes reach the API"           200 "$(code "$G/media/verify")"

docker stop "$P-api" >/dev/null
check "API down: gateway answers 502"        502 "$(code "$G/api/feed")"
docker start "$P-api" >/dev/null
back=000; for _ in $(seq 1 20); do back="$(code "$G/api/feed")"; [ "$back" = 200 ] && break; sleep 2; done
check "API back: traffic flows again"        200 "$back"

if [ "$fails" -gt 0 ]; then
  echo "--- APISIX log"; docker logs "$P-apisix" 2>&1 | grep -vE 'new plugins|reloaded' | tail -30
  echo "$fails check(s) failed."; exit 1
fi
echo "All gateway checks passed ($APISIX_IMAGE)."
