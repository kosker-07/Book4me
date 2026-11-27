# UI preview (owner request 27 Nov 2026): serves web/ from the top of the UI line at /app/
# and forwards every other path (/api, /giris, ...) to the staging API. Never merged to base.
FROM caddy:2.8.4-alpine
COPY web /srv/app
COPY preview/Caddyfile /etc/caddy/Caddyfile
