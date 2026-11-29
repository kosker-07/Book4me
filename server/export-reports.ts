// ATLAS-EXPORT-1 (#1121, S1-118/119) — the report registry the assistant's `export_report` tool names.
// The assistant does not build a second exporter: every entry runs the same scoped query its screen runs,
// so a file has the same rows, the same tenant scope and the same masking as the download next to it.
import { pool } from "./db";
import { AuthedRequest, httpError, Role } from "./http";
import { auditQuery } from "./audit-read-routes";
import { SALES_EXPORT_COLUMNS, salesFilters, salesRows } from "./report-routes";
import { ExportFormat, assertExportSize, exportFilters, exportRowCap } from "./export";

export interface ReportScope { userId: string; role: Role; agencyId: string | null }
export interface ReportFile {
  report: string; name: string; entityType: string; columns: string[]; rows: any[]; filters: Record<string, string>;
}

interface ReportDefinition {
  entityType: string;
  /** The same role gate the screen route uses; a caller outside it gets no file. */
  roles: readonly Role[];
  run(scope: ReportScope, q: Record<string, unknown>): Promise<{ columns: string[]; rows: any[]; filters: Record<string, string> }>;
}

const asRequest = (scope: ReportScope) =>
  ({ auth: { sub: scope.userId, role: scope.role, agencyId: scope.agencyId } }) as unknown as AuthedRequest;

export const EXPORT_REPORTS: Record<string, ReportDefinition> = {
  sales: {
    entityType: "sales",
    roles: ["system_admin", "back_office", "master_agency"],
    async run(scope, q) {
      const rows = await salesRows(asRequest(scope), salesFilters(q), exportRowCap());
      return { columns: SALES_EXPORT_COLUMNS, rows, filters: exportFilters(q) };
    }
  },
  audit: {
    entityType: "audit",
    roles: ["system_admin", "back_office"],
    async run(_scope, q) {
      const { args, select } = auditQuery("operator", q, null);
      const { rows } = await pool.query(`${select} LIMIT ${exportRowCap() + 1}`, args);
      assertExportSize(rows);
      return {
        columns: ["id", "created_at", "actor_id", "agency_id", "action", "entity_type", "entity_id", "target_agency_id", "before", "after"],
        rows, filters: exportFilters(q)
      };
    }
  }
};

/** One report, scoped and gated, ready to serialise. Throws 404 for an unknown name, 403 outside the role gate. */
export async function exportReport(report: string, scope: ReportScope, format: ExportFormat, q: Record<string, unknown>): Promise<ReportFile> {
  const def = Object.hasOwn(EXPORT_REPORTS, report) ? EXPORT_REPORTS[report] : undefined;
  if (!def) throw httpError(404, "UNKNOWN_REPORT");
  if (!def.roles.includes(scope.role)) throw httpError(403, "REPORT_FORBIDDEN");
  const { columns, rows, filters } = await def.run(scope, q);
  return { report, name: report, entityType: def.entityType, columns, rows, filters };
}
