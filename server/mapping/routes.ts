// S4-011c/S4-013: operator review queue for supplier hotel mappings.
// Non-operators get the same 404 as an unknown URL: these endpoints do not exist for them.
import { Router } from "express";
import { pool, withTransaction } from "../db";
import { audit, authenticate, httpError, type AuthedRequest } from "../http";
import { h } from "../admin-routes";
import { approveMapping, listPendingMappings, rejectMapping } from "./service";
import { detectSuspiciousMappings, freezeMapping, listAlerts } from "./suspicious-service";

export const mappingRouter = Router();

const operatorOnly = (req: unknown): string => {
  const auth = (req as AuthedRequest).auth!;
  if (auth.role !== "system_admin") throw httpError(404, "NOT_FOUND");
  return auth.sub;
};

mappingRouter.get("/api/operator/mappings/pending", authenticate, h(async (req, res) => {
  operatorOnly(req);
  const limit = Number(req.query.limit ?? 100);
  res.json({ items: await listPendingMappings(pool, Number.isFinite(limit) ? limit : 100) });
}));

mappingRouter.get("/api/operator/mappings/alerts", authenticate, h(async (req, res) => {
  operatorOnly(req);
  const limit = Number(req.query.limit ?? 100);
  res.json({ items: await listAlerts(pool, Number.isFinite(limit) ? limit : 100) });
}));

// S4-014: re-run detection by hand; the daily job calls the same service.
mappingRouter.post("/api/operator/mappings/detect", authenticate, h(async (req, res) => {
  operatorOnly(req);
  res.json(await detectSuspiciousMappings(pool));
}));

mappingRouter.post("/api/operator/mappings/:id/approve", authenticate, h(async (req, res) => {
  const actorId = operatorOnly(req);
  res.json(await decide(String(req.params.id), actorId, "matched", null));
}));

mappingRouter.post("/api/operator/mappings/:id/reject", authenticate, h(async (req, res) => {
  const actorId = operatorOnly(req);
  const note = typeof req.body?.note === "string" ? req.body.note.slice(0, 500) : null;
  res.json(await decide(String(req.params.id), actorId, "rejected", note));
}));

// S4-015: freeze pulls the offers from sale, returns the affected bookings, and writes the audit row.
mappingRouter.post("/api/operator/mappings/:id/freeze", authenticate, h(async (req, res) => {
  const actorId = operatorOnly(req);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.slice(0, 500) : null;
  const result = await withTransaction(async (db) => {
    const frozen = await freezeMapping(db, String(req.params.id), actorId, reason);
    if (!frozen) throw httpError(409, "MAPPING_NOT_FREEZABLE");
    await audit(db, actorId, null, "mapping.frozen", "supplier_hotel", String(req.params.id),
      { after: { reason, hotelId: frozen.hotelId, affectedBookings: frozen.affectedBookings } });
    return frozen;
  });
  res.json(result);
}));

const decide = async (id: string, actorId: string, status: "matched" | "rejected", note: string | null) =>
  withTransaction(async (db) => {
    const result = status === "matched"
      ? await approveMapping(db, id, actorId)
      : await rejectMapping(db, id, actorId, note);
    // Unknown id and already-decided rows both look the same to the caller.
    if (!result) throw httpError(409, "MAPPING_NOT_PENDING");
    await audit(db, actorId, null, `mapping.${status === "matched" ? "approved" : "rejected"}`,
      "supplier_hotel", id, { after: result });
    return result;
  });
