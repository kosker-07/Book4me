#!/usr/bin/env bash
# CI-14: fail when test/CI Postgres runs left too many dangling Docker volumes behind.
# Read-only on purpose: this guard counts volumes and never deletes one. Cleanup is a manual,
# documented step (docs/CI_DOCKER_VOLUME_HYGIENE.md).
#
#   scripts/check-docker-volume-leak.sh
#     DOCKER_VOLUME_LIMIT  dangling-volume budget, default 50
#     DOCKER               docker binary, default "docker" (tests pass a stub)
#
# Exit 0 = within budget or Docker unavailable, 1 = over budget.
set -u

LIMIT="${DOCKER_VOLUME_LIMIT:-50}"
DOCKER="${DOCKER:-docker}"

if ! command -v "$DOCKER" >/dev/null 2>&1; then
  echo "SKIP check-docker-volume-leak: '$DOCKER' not found, no Docker on this machine."
  exit 0
fi

if ! output="$("$DOCKER" volume ls -q --filter dangling=true 2>&1)"; then
  echo "SKIP check-docker-volume-leak: docker volume ls failed:"
  echo "$output"
  exit 0
fi

count=$(printf '%s\n' "$output" | grep -c .)
echo "dangling Docker volumes: $count (limit $LIMIT)"

if [ "$count" -gt "$LIMIT" ]; then
  echo "FAIL check-docker-volume-leak: $count dangling volumes exceed the limit of $LIMIT."
  echo "A test Postgres container must use --tmpfs /var/lib/postgresql/data, or be removed with docker rm -fv."
  echo "Cleanup is manual and documented in docs/CI_DOCKER_VOLUME_HYGIENE.md (anonymous volumes only)."
  exit 1
fi

echo "OK check-docker-volume-leak: within the limit."
exit 0
