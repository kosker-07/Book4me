export default {
  id: "M251",
  what: "all_dmc alt acentelere sızar: alt acente tüm DMC duyurusunu görür",
  expect: ["S1 ANN h — an all-DMC post never reaches a sub-agency"],
  tests: ["tests/server/announcements.integration.test.ts"],
  edits: [[
    "server/announcement-routes.ts",
    "    parts.push(\"a.audience_type = 'all_sub'\");",
    "    parts.push(\"a.audience_type IN ('all_dmc', 'all_sub')\");"
  ]]
};
