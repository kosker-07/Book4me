#!/usr/bin/env bash
# CI-14: throwaway Postgres for local test runs. The data dir is a tmpfs, so Docker never creates
# an anonymous volume, and the container is removed with -v when this script exits.
#
#   scripts/run-test-postgres.sh
#     PG_PORT            host port, default 55432
#     PG_CONTAINER_NAME  container name, default b4b-test-pg-<pid>
#     PG_IMAGE           image, default postgres:16
#     PG_READY_TIMEOUT   seconds to wait for pg_isready, default 60
#     DOCKER             docker binary, default "docker"
set -u

NAME="${PG_CONTAINER_NAME:-b4b-test-pg-$$}"
PORT="${PG_PORT:-55432}"
IMAGE="${PG_IMAGE:-postgres:16}"
READY_TIMEOUT="${PG_READY_TIMEOUT:-60}"
DOCKER="${DOCKER:-docker}"

cleanup() {
  "$DOCKER" rm -fv "$NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

# Remove the same-named container left behind by a crashed earlier run.
cleanup

"$DOCKER" run -d --name "$NAME" -p "127.0.0.1:$PORT:5432" \
  -e POSTGRES_USER=bed4book -e POSTGRES_PASSWORD=bed4book -e POSTGRES_DB=bed4book_test \
  --tmpfs /var/lib/postgresql/data "$IMAGE" >/dev/null || {
  echo "FAIL: could not start $IMAGE as $NAME on port $PORT" >&2
  exit 1
}

elapsed=0
until "$DOCKER" exec "$NAME" pg_isready -U bed4book -d bed4book_test >/dev/null 2>&1; do
  if [ "$elapsed" -ge "$READY_TIMEOUT" ]; then
    echo "FAIL: postgres did not become ready in ${READY_TIMEOUT}s" >&2
    exit 1
  fi
  sleep 1
  elapsed=$((elapsed + 1))
done

echo "postgres ready on 127.0.0.1:$PORT"
echo "DATABASE_URL=postgres://bed4book:bed4book@127.0.0.1:$PORT/bed4book_test"
echo "container $NAME uses a tmpfs data dir; Ctrl-C stops it and removes it with -v"
# Run docker wait in the background so a Ctrl-C reaches the EXIT trap at once.
"$DOCKER" wait "$NAME" >/dev/null 2>&1 &
wait $! || true
