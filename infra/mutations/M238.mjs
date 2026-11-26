// Mutation M238 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M238",
  "what": "Yayın penceresi kapısı kaldırılır: henüz yayınlanmamış duyuru görünür olur",
  "expect": [
    "S1 ANN c — publish and expire windows hold"
  ],
  "tests": [
    "tests/server/announcements.integration.test.ts"
  ],
  "edits": [
    [
      "server/announcement-routes.ts",
      "const LIVE = \"a.publish_at <= now() AND (a.expires_at IS NULL OR a.expires_at > now()) AND a.archived_at IS NULL\";",
      "const LIVE = \"(a.expires_at IS NULL OR a.expires_at > now()) AND a.archived_at IS NULL\";"
    ]
  ]
};
