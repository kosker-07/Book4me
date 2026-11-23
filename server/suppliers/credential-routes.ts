// S4-010a (#571): operator-only supplier credential entry. system_admin only; every other role gets the
// same 404 as an unknown URL. The response reports configured state and update time, never the values.
import { Router } from "express";
import { pool } from "../db";
import { authenticate, httpError, type AuthedRequest } from "../http";
import { h } from "../admin-routes";
import { readSupplierCredentialInfo, saveSupplierCredentials } from "./credentials";

export const supplierCredentialRouter = Router();

const requireOperator = (req: AuthedRequest) => {
  if (!req.auth || req.auth.role !== "system_admin") throw httpError(404, "NOT_FOUND");
};

supplierCredentialRouter.get(
  "/api/operator/suppliers/:supplier/credentials",
  authenticate,
  h(async (req, res) => {
    requireOperator(req as AuthedRequest);
    const supplier = String((req as AuthedRequest).params.supplier || "");
    res.json(await readSupplierCredentialInfo(pool, supplier));
  }),
);

supplierCredentialRouter.put(
  "/api/operator/suppliers/:supplier/credentials",
  authenticate,
  h(async (req, res) => {
    requireOperator(req as AuthedRequest);
    const supplier = String((req as AuthedRequest).params.supplier || "");
    const body = (req as AuthedRequest).body as { apiKey?: unknown; secret?: unknown } | null;
    const apiKey = body?.apiKey;
    const secret = body?.secret;
    if (typeof apiKey !== "string" || !apiKey.trim() || typeof secret !== "string" || !secret.trim()) {
      throw httpError(400, "VALIDATION_FAILED");
    }
    res.json(await saveSupplierCredentials(pool, supplier, { apiKey, secret }));
  }),
);
