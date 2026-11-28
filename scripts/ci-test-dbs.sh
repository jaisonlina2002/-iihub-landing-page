#!/usr/bin/env bash
# Throwaway test databases for the backend CI steps (Postgres, Redis, Mongo).
#   ci-test-dbs.sh start   start the three containers and return at once, so
#                          they boot while dependencies install and type-check
#   ci-test-dbs.sh wait    wait up to 180 s for all three; if they are not
#                          healthy, print their logs, start them again once
#                          and wait another 180 s
# The runner's job-end hook removes the containers; the images stay cached.
set -euo pipefail

start_db() { # name image docker-args...
  local name="$1" image="$2"
  shift 2
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker run -d --name "$name" "$@" "$image" >/dev/null
}

start_all() {
  start_db ci-postgres postgres:16-alpine -p 5432:5432 -e POSTGRES_USER=aems_user -e POSTGRES_PASSWORD=aems_password -e POSTGRES_DB=iihub_aems_test --health-cmd="pg_isready -U aems_user -d iihub_aems_test" --health-interval=2s --health-timeout=5s --health-retries=30
  start_db ci-redis redis:7-alpine -p 6379:6379 --health-cmd="redis-cli ping || exit 1" --health-interval=2s --health-timeout=5s --health-retries=30
  start_db ci-mongo mongo:7 -p 27017:27017 --health-cmd="mongosh --quiet --eval 'db.adminCommand({ping:1}).ok' || exit 1" --health-interval=2s --health-timeout=5s --health-retries=30
}

ready() {
  docker exec ci-postgres pg_isready -q -U aems_user -d iihub_aems_test >/dev/null 2>&1 \
    && docker exec ci-redis redis-cli ping 2>/dev/null | grep -q PONG \
    && docker exec ci-mongo mongosh --quiet --eval 'db.adminCommand({ping:1}).ok' 2>/dev/null | grep -q 1
}

wait_ready() { # every 2 s for up to 180 s; a container that exited fails at once
  local i
  for i in $(seq 1 90); do
    if ready; then echo "Postgres, Redis and Mongo ready after $((i * 2)) s."; return 0; fi
    if docker ps -a --filter 'name=^ci-(postgres|redis|mongo)$' --format '{{.Status}}' | grep -q '^Exited'; then return 1; fi
    sleep 2
  done
  return 1
}

dump_logs() {
  docker ps -a || true
  for c in ci-postgres ci-redis ci-mongo; do
    echo "--- logs: $c ---"
    docker logs --tail 200 "$c" 2>&1 || true
  done
}

case "${1:-}" in
  start)
    start_all
    echo "Test databases starting."
    ;;
  wait)
    wait_ready && exit 0
    echo "::warning::Test databases not healthy; starting them again."
    dump_logs
    start_all
    wait_ready && exit 0
    echo "::error::Test databases did not become healthy after a retry."
    dump_logs
    exit 1
    ;;
  *)
    echo "usage: $0 start|wait" >&2
    exit 2
    ;;
esac
