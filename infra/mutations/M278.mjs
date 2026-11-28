// Mutation M278 — CRM-MODULE-1 (#975, S1-190). Drops the row migration 155 adds, so db:migrate leaves
// the DMC role template without 'crm' and the CRM API answers 403 CRM_NOT_ENABLED for a DMC manager.
export default {
  "id": "M278",
  "what": "Migration 155 crm şablon satırı düşürülür: DMC yöneticisi CRM'e ulaşamaz",
  "expect": [
    "S1-190a: a migrated database gives the DMC role template CRM, so a DMC manager reads the CRM API"
  ],
  "tests": [
    "tests/server/s1-190-crm-template-default.integration.test.ts"
  ],
  "edits": [
    [
      "server/migrations/155_department_template_crm.sql",
      "INSERT INTO department_permissions (role, module) VALUES ('master_agency','crm')",
      "-- M278: crm row dropped"
    ]
  ]
};
