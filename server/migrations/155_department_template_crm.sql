-- Migration 155 — CRM-MODULE-1 (#975, S1-190 / S1.21): the DMC role template had no 'crm' row.
-- 073 seeded master_agency with hotel/transfer/flight/tour/finance/reservations/reports only, and
-- crmAllowed() intersects the template (PERMISSION_SQL role_allows), so on a real database every DMC
-- user got 403 CRM_NOT_ENABLED even with the package module and the operator toggle open.
--
-- The row only restores the template input. CRM is still TOGGLE_GATED (permissions.ts), so it stays
-- closed until the operator opens it for the agency (S1-011, S1-013).
INSERT INTO department_permissions (role, module) VALUES ('master_agency','crm')
ON CONFLICT DO NOTHING;
