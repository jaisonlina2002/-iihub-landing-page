#!/usr/bin/env bash
# Starts APISIX with infra/gateway/{config,apisix}.yaml in front of four
# stand-in backend copies (core-1, core-2, content-1, content-2) and checks what
# the gateway must do: routing per container, balancing, sticky live updates,
# limits, headers and failover. Needs Docker. Run from the repo root:
#   bash infra/gateway/test/check-gateway.sh
# CI runs it on every change under infra/gateway/.
set -euo pipefail

APISIX_IMAGE="$(grep -oE 'apache/apisix:[^[:space:]"]+' docker-compose.yml | head -1)"
NODE_IMAGE=node:22-alpine
CURL_IMAGE=curlimages/curl:8.11.1
P="gwcheck-$$"
G="http://$P-gateway:9080"
COPIES="core-1 core-2 content-1 content-2"
fails=0

cleanup() {
  for n in $COPIES; do docker rm -f "$P-$n" >/dev/null 2>&1 || true; done
  docker rm -f "$P-gateway" >/dev/null 2>&1 || true
  docker network rm "$P" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$P" >/dev/null
for n in $COPIES; do
  docker run -d --name "$P-$n" --network "$P" --network-alias "$n" -e NAME="$n" \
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

# Wait for the gateway and the first healthy checks of every copy.
for _ in $(seq 1 30); do
  [ "$(spread /api/x 8 '')" = "core-1 core-2" ] && break
  sleep 2
done

# Routing and balancing
check "core paths are balanced over core-1 and core-2"       "core-1 core-2"       "$(spread /api/auth/me 8 '')"
check "content paths are balanced over content-1 and -2"     "content-1 content-2" "$(spread /api/feed 8 '')"
check "/api/posts goes to content"                           "content"             "$(node_of "$G/api/posts/p1" | cut -d- -f1)"
check "/api/me goes to content"                              "content"             "$(node_of "$G/api/me/post-stats" | cut -d- -f1)"
check "/api/applications goes to content"                    "content"             "$(node_of "$G/api/applications" | cut -d- -f1)"
check "/media goes to content"                               "content"             "$(node_of "$G/media/verify" | cut -d- -f1)"
check "/api/profile goes to core"                            "core"                "$(node_of "$G/api/profile" | cut -d- -f1)"
check "/health goes to core"                                 "core"                "$(node_of "$G/health" | cut -d- -f1)"
check "live updates stay on one core copy per browser"       "1"                   "$(spread '/socket.io/?EIO=4&transport=polling' 8 '-H Cookie:i2hub_did=device-a' | wc -w | tr -d ' ')"
check "live updates go to core"                              "core"                "$(spread '/socket.io/?EIO=4&transport=polling' 2 '-H Cookie:i2hub_did=device-a' | cut -d- -f1)"
check "live updates: WebSocket upgrade"                      101                   "$(code --max-time 5 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' "$G/socket.io/?EIO=4&transport=websocket")"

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

# Failover: one copy down, the other answers; both down, 502; back, traffic flows.
docker stop "$P-core-1" >/dev/null
ok=0; for _ in $(seq 1 10); do [ "$(code "$G/api/auth/me")" = 200 ] && ok=$((ok + 1)); done
check "core-1 down: every request still answered (by core-2)" 10 "$ok"
docker stop "$P-core-2" >/dev/null
check "both core copies down: gateway answers 502"            502 "$(code "$G/api/auth/me")"
check "content keeps working while core is down"              200 "$(code "$G/api/feed")"
docker start "$P-core-1" "$P-core-2" >/dev/null
back=000; for _ in $(seq 1 20); do back="$(code "$G/api/auth/me")"; [ "$back" = 200 ] && break; sleep 2; done
check "core back: traffic flows again"                        200 "$back"

if [ "$fails" -gt 0 ]; then
  echo "--- APISIX log"; docker logs "$P-gateway" 2>&1 | grep -vE 'new plugins|reloaded|healthcheck' | tail -30
  echo "$fails check(s) failed."; exit 1
fi
echo "All gateway checks passed ($APISIX_IMAGE)."
