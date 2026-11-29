// ATLAS-EXPORT-1 (#1121, S1-118/119) — a report the assistant hands back as a file.
// The file is built by the REP-EXPORT-1 layer (same rows, same scope, same audit row) and stored once,
// bound to the user who asked for it and to a short expiry. The chat shows a download card; only that
// user can open the link, and only while it is unexpired.
import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { pool } from "./db";
import { auditExport, ExportFormat, renderExport } from "./export";
import { exportReport, ReportScope } from "./export-reports";
import { httpError } from "./http";
import { authenticate } from "./http";
import { h } from "./admin-routes";

export const EXPORT_LINK_TTL_SECONDS = 15 * 60;

const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const CONTENT_TYPES: Record<ExportFormat, string> = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf"
};

export interface ExportCard {
  report: string; name: string; format: ExportFormat; rowCount: number; empty: boolean;
  filters: Record<string, string>; createdAt: string; expiresAt: string; downloadUrl: string;
}

/** Build, store and audit one assistant file. Returns the download card the chat shows. */
export async function createReportFile(scope: ReportScope, report: string, format: ExportFormat, q: Record<string, unknown>): Promise<ExportCard> {
  const file = await exportReport(report, scope, format, q);
  const spec = { name: file.name, entityType: file.entityType, columns: file.columns, rows: file.rows, format, filters: file.filters };
  const { body, createdAt, user } = await renderExport(spec, scope.userId);
  const token = "b4b_export_" + randomBytes(24).toString("base64url");
  const expiresAt = new Date(createdAt.getTime() + EXPORT_LINK_TTL_SECONDS * 1000);
  // Each new file prunes links that died over a day ago, so the table does not grow without bound.
  await pool.query("DELETE FROM export_files WHERE expires_at < now() - interval '1 day'");
  await pool.query(
    `INSERT INTO export_files (token_digest, user_id, agency_id, name, format, filters, row_count, content_type, body, created_at, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11)`,
    [digest(token), scope.userId, scope.agencyId, file.name, format, JSON.stringify(file.filters), file.rows.length, CONTENT_TYPES[format], body, createdAt, expiresAt]
  );
  await auditExport({ sub: scope.userId, agencyId: scope.agencyId }, spec, user);
  return {
    report, name: file.name, format, rowCount: file.rows.length, empty: file.rows.length === 0,
    filters: file.filters, createdAt: createdAt.toISOString(), expiresAt: expiresAt.toISOString(),
    downloadUrl: `/api/exports/${token}`
  };
}

/** Read one stored file for its owner only. Another user gets 404 (the link's existence is not disclosed);
 *  the owner gets 410 once it has expired. */
export async function downloadReportFile(token: string, userId: string) {
  const row = (await pool.query(
    `SELECT user_id, name, format, content_type, body, expires_at FROM export_files WHERE token_digest = $1`,
    [digest(token)]
  )).rows[0];
  if (!row || row.user_id !== userId) throw httpError(404, "NOT_FOUND");
  if (new Date(row.expires_at).getTime() <= Date.now()) throw httpError(410, "EXPORT_LINK_EXPIRED");
  return row;
}

export const exportFilesRouter = Router();

exportFilesRouter.get("/api/exports/:token", authenticate, h(async (req: any, res: any) => {
  const file = await downloadReportFile(String(req.params.token), req.auth!.sub);
  res.setHeader("Content-Disposition", `attachment; filename="bed4book-${file.name}.${file.format}"`);
  res.type(file.content_type).send(file.body);
}));
