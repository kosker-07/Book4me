# Docker volume hygiene on the CI host (CI-14)

The Postgres image declares `VOLUME /var/lib/postgresql/data`. Every container that omits a mount
for that path gets a fresh anonymous volume, and Docker keeps that volume after the container is
gone. One CI run with ten mutation shards used to add ten volumes. On 24 Nov the owner laptop held
1748 volumes and dockerd alone used about 53% CPU.

## Prevention (already in the repo)

- CI service containers: `--tmpfs /var/lib/postgresql/data` in
  `.github/workflows/bed4book-v1-server.yml` (jobs `server`, `perf`, `mutation`).
- Local test Postgres: `scripts/run-test-postgres.sh`. It uses a tmpfs data dir and removes its
  container with `docker rm -fv` on exit.
- Any ad-hoc `docker run ... postgres` you write by hand: add `--tmpfs /var/lib/postgresql/data`,
  or use `--rm` and `docker rm -fv` when you remove the container.

## Check for a leak

```bash
bash scripts/check-docker-volume-leak.sh          # read-only, fails above 50 dangling volumes
docker volume ls --filter dangling=true | wc -l  # same number, by hand
```

The nightly job `docker-volume-guard` runs the same guard. It never runs on a pull request.

## Prune, anonymous volumes only

Docker cannot tell anonymous from named volumes in a listing, but it can tell used from unused.
`dangling=true` means no container references the volume, running or stopped. That includes the
named volumes of `jarvis-pg`, uptime-kuma and netdata, which are always referenced, so this command
cannot remove them.

Run it only with owner approval, and never while a test run is about to start or is running:

```bash
# 1. look first
docker volume ls --filter dangling=true

# 2. remove exactly those volumes
docker volume ls -q --filter dangling=true | xargs -r docker volume rm
```

Never run `docker volume prune --all`, `docker volume rm "$(docker volume ls -q)"` or
`docker system prune --volumes`. Each of them can remove data you still need, and `--all` removes
named volumes too.

## History

CI-14 (#601) added the guard, the tmpfs mounts and this page. Related: #452 CI-9, #598 CI-13.
