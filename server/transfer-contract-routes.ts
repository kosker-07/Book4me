// TR2b (S1.23, S1-200..S1-203): transfer contract form and Excel import for transfer contracts.
// The form and the import write only drafts: a contract becomes sellable through the normal publish step,
// never through an upload. A DMC whose scope lacks transfer is refused with 403 on both paths, and another
// DMC's contract or import answers exactly like a missing one (404).
import express, { Router } from "express";
import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "./db";
import { audit, AuthedRequest, httpError, isPlatformWide, uuidParam } from "./http";
import { h, managers } from "./admin-routes";
import { importOwnerFor, importScope } from "./contract-import-routes";
import { TRANSFER_CANCELLATION_TYPES, UUID_RE, validateTransferContract } from "./validation";
import { hasTransferScope, transferScope } from "./transfer-scope";
import { readTransferGridPreview } from "./contract-import/transfer-reader";
import { planTransfers, TransferPlan, transferRowCount } from "./contract-import/transfer-plan";
import { MAX_ROWS_PER_IMPORT } from "./contract-import/plan";

export const transferContractRouter = Router();
const MAX_BYTES = 10 * 1024 * 1024;
const raw = express.raw({ type: () => true, limit: MAX_BYTES + 1 });

/** S1-203 a: both scope sources must list transfer; a hotel-only DMC is refused with 403. */
async function requireTransferScope(ownerAgencyId: string): Promise<void> {
  const agency = (await pool.query("SELECT contract_services FROM agencies WHERE id = $1", [ownerAgencyId])).rows[0];
  const dmc = (await pool.query("SELECT services FROM dmc_contracts WHERE agency_id = $1 ORDER BY version DESC LIMIT 1", [ownerAgencyId])).rows[0];
  transferScope({ contractServices: agency?.contract_services ?? [], dmcContractServices: dmc?.services ?? [] });
}

/** Scope evidence for a new contract: the DMC contract whose services carry transfer. */
async function scopeContractId(ownerAgencyId: string): Promise<string | null> {
  const row = (await pool.query(
    "SELECT id, services FROM dmc_contracts WHERE agency_id = $1 ORDER BY version DESC LIMIT 1", [ownerAgencyId])).rows[0];
  return row && (row.services as string[]).map(s => s.toLowerCase()).includes("transfer") ? row.id : null;
}

const contractScope = (req: AuthedRequest) => isPlatformWide(req.auth!.role)
  ? { sql: "true", params: [] as unknown[], platform: true }
  : { sql: "owner_agency_id = $2", params: [req.auth!.agencyId] as unknown[], platform: false };

async function contractRow(req: AuthedRequest, id: string) {
  const s = contractScope(req);
  const rows = (await pool.query(`SELECT * FROM transfer_contracts WHERE id = $1 AND ${s.sql}`, [id, ...s.params])).rows;
  if (!rows[0]) throw httpError(404, "TRANSFER_CONTRACT_NOT_FOUND");
  return rows[0];
}

const productSelect = "SELECT id, from_point, to_point, vehicle_type, capacity, price_minor::text, price_basis, valid_from, valid_to, status FROM transfer_products";
const productsOf = async (contractId: string) =>
  (await pool.query(`${productSelect} WHERE transfer_contract_id = $1 ORDER BY to_point, vehicle_type`, [contractId])).rows;

function previewSummary(contracts: TransferPlan[]) {
  return contracts.map((c, index) => ({
    index, currency: c.currency, productCount: c.products.length,
    validFrom: c.products.map(p => p.validFrom).sort()[0],
    validTo: c.products.map(p => p.validTo).sort().at(-1),
    products: c.products.map(p => ({
      from: p.from, to: p.to, vehicleType: p.vehicleType, capacity: p.capacity,
      priceMinor: p.priceMinor, validFrom: p.validFrom, validTo: p.validTo, sheet: p.importMeta.sheet, row: p.importMeta.row
    }))
  }));
}

// S1-200: transfer contract form. Missing or bad required fields answer 400 with the field named, and the
// transaction never starts, so neither a contract nor a product is written.
transferContractRouter.post("/api/admin/transfers/contracts", ...managers, h(async (req, res) => {
  const owner = await importOwnerFor(req, req.query.ownerAgencyId);
  await requireTransferScope(owner);
  const currencies = (await pool.query("SELECT code FROM currencies WHERE active")).rows.map(r => r.code);
  const errors: Record<string, string> = {};
  const input = validateTransferContract(req.body || {}, errors, currencies);
  if (!input) throw httpError(400, "INVALID_TRANSFER_CONTRACT", { fields: errors });
  const id = randomUUID();
  const created = await withTransaction(async (client) => {
    if ((await client.query("SELECT 1 FROM transfer_contracts WHERE owner_agency_id = $1 AND code = $2", [owner, input.code])).rowCount)
      throw httpError(409, "TRANSFER_CONTRACT_DUPLICATE");
    await client.query(
      `INSERT INTO transfer_contracts(id, owner_agency_id, dmc_contract_id, code, name, currency, valid_from, valid_to,
         cancellation_type, cancellation_policy, status, import_meta)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,'draft',$11::jsonb)`,
      [id, owner, await scopeContractId(owner), input.code, input.name, input.currency, input.validFrom, input.validTo,
        input.cancellationType, JSON.stringify(input.cancellationPolicy), JSON.stringify({ source: "form" })]);
    for (const p of input.products) {
      await client.query(
        `INSERT INTO transfer_products(transfer_contract_id, from_point, to_point, vehicle_type, capacity, price_minor,
           price_basis, valid_from, valid_to, status, import_meta)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft',$10::jsonb)`,
        [id, p.from, p.to, p.vehicleType, p.capacity, p.priceMinor, p.priceBasis, p.validFrom, p.validTo,
          JSON.stringify({ source: "form" })]);
    }
    const row = (await client.query("SELECT * FROM transfer_contracts WHERE id = $1", [id])).rows[0];
    await audit(client, req.auth!.sub, owner, "transfer_contract.created", "transfer_contract", id, { targetAgencyId: owner, after: row });
    return row;
  }).catch((e: any) => {
    if (e?.code === "23505") throw httpError(409, "TRANSFER_CONTRACT_DUPLICATE");
    throw e;
  });
  res.status(201).json({ ...created, products: await productsOf(id) });
}));

transferContractRouter.get("/api/admin/transfers/contracts", ...managers, h(async (req, res) => {
  const s = contractScope(req);
  const rows = (await pool.query(
    `SELECT c.id, c.owner_agency_id, c.code, c.name, c.currency, c.valid_from, c.valid_to, c.cancellation_type, c.status,
            count(p.id)::int AS product_count
       FROM transfer_contracts c LEFT JOIN transfer_products p ON p.transfer_contract_id = c.id
      WHERE ${s.platform ? "true" : "c.owner_agency_id = $1"}
      GROUP BY c.id ORDER BY c.created_at DESC LIMIT 100`, s.platform ? [] : s.params)).rows;
  res.json({ items: rows });
}));

transferContractRouter.get("/api/admin/transfers/contracts/:id", ...managers, h(async (req, res) => {
  const row = await contractRow(req, uuidParam(req, "TRANSFER_CONTRACT_NOT_FOUND"));
  res.json({ ...row, products: await productsOf(row.id) });
}));

// S1-254: publish or withdraw a transfer contract and its products. The sale reads only active rows, so
// these two routes are the only way a contract reaches the market. Activating a contract never activates
// its draft products.
const TRANSFER_STATUSES = ["active", "inactive"] as const;
type TransferStatus = typeof TRANSFER_STATUSES[number];

function statusInput(body: any): TransferStatus {
  const status = body?.status;
  if (!TRANSFER_STATUSES.includes(status)) throw httpError(400, "VALIDATION_FAILED", { fields: { status: "ACTIVE_OR_INACTIVE" } });
  return status;
}

function checkTransition(from: string, to: TransferStatus) {
  const allowed = (from === "draft" && to === "active") || (from === "active" && to === "inactive")
    || (from === "inactive" && to === "active");
  if (!allowed) throw httpError(409, "INVALID_TRANSITION");
}

transferContractRouter.patch("/api/admin/transfers/contracts/:id/status", ...managers, h(async (req, res) => {
  const id = uuidParam(req, "TRANSFER_CONTRACT_NOT_FOUND");
  const status = statusInput(req.body);
  const row = await contractRow(req, id);
  checkTransition(row.status, status);
  if (status === "active" && !(await pool.query(
    "SELECT 1 FROM transfer_products WHERE transfer_contract_id = $1 LIMIT 1", [id])).rowCount)
    throw httpError(409, "TRANSFER_CONTRACT_EMPTY");
  const updated = await withTransaction(async (client) => {
    const next = (await client.query(
      "UPDATE transfer_contracts SET status = $2, updated_at = now() WHERE id = $1 AND status = $3 RETURNING *",
      [id, status, row.status])).rows[0];
    if (!next) throw httpError(409, "INVALID_TRANSITION");
    await audit(client, req.auth!.sub, row.owner_agency_id, "transfer_contract.status_changed", "transfer_contract", id,
      { targetAgencyId: row.owner_agency_id, before: { status: row.status }, after: { status } });
    return next;
  });
  res.json(updated);
}));

transferContractRouter.patch("/api/admin/transfers/contracts/:id/products/:productId/status", ...managers, h(async (req, res) => {
  const contract = await contractRow(req, uuidParam(req, "TRANSFER_CONTRACT_NOT_FOUND"));
  const productId = String(req.params.productId || "");
  if (!UUID_RE.test(productId)) throw httpError(404, "TRANSFER_PRODUCT_NOT_FOUND");
  const status = statusInput(req.body);
  const product = (await pool.query(
    "SELECT id, status FROM transfer_products WHERE id = $1 AND transfer_contract_id = $2", [productId, contract.id])).rows[0];
  if (!product) throw httpError(404, "TRANSFER_PRODUCT_NOT_FOUND");
  checkTransition(product.status, status);
  const updated = await withTransaction(async (client) => {
    const next = (await client.query(
      "UPDATE transfer_products SET status = $2, updated_at = now() WHERE id = $1 AND status = $3 RETURNING *",
      [productId, status, product.status])).rows[0];
    if (!next) throw httpError(409, "INVALID_TRANSITION");
    await audit(client, req.auth!.sub, contract.owner_agency_id, "transfer_product.status_changed", "transfer_product", productId,
      { targetAgencyId: contract.owner_agency_id, before: { status: product.status }, after: { status } });
    return next;
  });
  res.json(updated);
}));

// S1-201: Excel upload. Preview stages the plan and writes nothing else; confirm writes one draft contract
// per currency with exactly the valid rows. Bad rows are listed and never written.
transferContractRouter.post("/api/transfers/import/preview", ...managers, raw, h(async (req, res) => {
  const owner = await importOwnerFor(req, req.query.ownerAgencyId);
  await requireTransferScope(owner);
  const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!file.length) throw httpError(400, "FILE_REQUIRED");
  if (file.length > MAX_BYTES) throw httpError(413, "FILE_TOO_LARGE");
  let grid;
  try { grid = readTransferGridPreview(file); }
  catch (e) { const code = String((e as Error).message); throw httpError(422, code === "FILE_TOO_LARGE" ? code : "INVALID_XLSX"); }
  const planned = planTransfers(grid.rows);
  const skipped = [...grid.skipped, ...planned.skipped];
  if (!planned.contracts.length) throw httpError(422, "NO_TRANSFERS_FOUND", { skipped });
  if (transferRowCount(planned.contracts) > MAX_ROWS_PER_IMPORT) throw httpError(413, "TOO_MANY_ROWS");
  const sha = createHash("sha256").update(file).digest("hex");
  const done = (await pool.query(
    "SELECT id FROM contract_imports WHERE owner_agency_id = $1 AND kind = 'transfer' AND file_sha256 = $2 AND status = 'confirmed'",
    [owner, sha])).rows[0];
  if (done) throw httpError(409, "DUPLICATE_IMPORT", { importId: done.id });
  let fileName = String(req.headers["x-file-name"] ?? "");
  try { fileName = decodeURIComponent(fileName); } catch { /* keep as sent */ }
  fileName = fileName.slice(0, 200);
  const id = (await pool.query(
    `INSERT INTO contract_imports(owner_agency_id, uploaded_by, file_name, file_sha256, preview, kind)
     VALUES ($1,$2,$3,$4,$5,'transfer') RETURNING id`,
    [owner, req.auth!.sub, fileName, sha,
      JSON.stringify({ contracts: planned.contracts, skipped, warnings: [...grid.warnings, ...planned.warnings] })])).rows[0].id;
  res.status(201).json({
    importId: id, sha256: sha, contracts: previewSummary(planned.contracts), skipped,
    warnings: [...grid.warnings, ...planned.warnings].slice(0, 500)
  });
}));

transferContractRouter.get("/api/transfers/imports", ...managers, h(async (req, res) => {
  const s = importScope(req);
  const rows = (await pool.query(
    `SELECT id, owner_agency_id, file_name, status, created_at, confirmed_at, result FROM contract_imports
      WHERE kind = 'transfer' AND ${s.sql === "true" ? "true" : "owner_agency_id = $1"}
      ORDER BY created_at DESC LIMIT 100`, s.sql === "true" ? [] : s.params)).rows;
  res.json({ items: rows });
}));

// S1-202: the cancellation type and cancellation policy are the uploader's choice; every product keeps the
// validity window the sheet set. A missing or unknown type answers 400 and leaves the preview open.
transferContractRouter.post("/api/transfers/import/:id/confirm", ...managers, h(async (req, res) => {
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), s = importScope(req), b = req.body || {};
  const imp = (await pool.query(`SELECT * FROM contract_imports WHERE id = $1 AND kind = 'transfer' AND ${s.sql}`, [id, ...s.params])).rows[0];
  if (!imp) throw httpError(404, "IMPORT_NOT_FOUND");
  if (imp.status === "confirmed") throw httpError(409, "ALREADY_CONFIRMED");
  // S1-045b: a scope narrowing is effective at once, so re-check it before the confirm writes drafts.
  await requireTransferScope(imp.owner_agency_id);
  const preview = imp.preview;
  if (!preview || typeof preview !== "object" || Array.isArray(preview)) throw httpError(409, "IMPORT_INVALID");
  const errors: Record<string, string> = {};
  if (!TRANSFER_CANCELLATION_TYPES.includes(b.cancellationType)) errors.cancellationType = "NO_SHOW_OR_CANCELLABLE_OR_PARTIALLY_CANCELLABLE";
  if (b.cancellationPolicy !== undefined && b.cancellationPolicy !== null
    && (typeof b.cancellationPolicy !== "object" || Array.isArray(b.cancellationPolicy))) errors.cancellationPolicy = "MUST_BE_AN_OBJECT";
  if (b.name !== undefined && (typeof b.name !== "string" || !b.name.trim() || b.name.length > 200)) errors.name = "REQUIRED";
  if (b.code !== undefined && !/^[A-Z0-9_-]{1,40}$/.test(String(b.code))) errors.code = "A_Z_0_9_DASH_UNDERSCORE";
  if (Object.keys(errors).length) throw httpError(400, "INVALID_TRANSFER_CONTRACT", { fields: errors });

  const plans: TransferPlan[] = Array.isArray(preview.contracts) ? preview.contracts : [];
  const dmcContractId = await scopeContractId(imp.owner_agency_id);
  const base = b.code ?? ("XLS-T-" + String(imp.file_sha256).slice(0, 12).toUpperCase());
  const name = (b.name ?? imp.file_name ?? "Transfer Excel import").trim().slice(0, 200) || "Transfer Excel import";
  const result = await withTransaction(async (client: PoolClient) => {
    const lock = await client.query("UPDATE contract_imports SET status = 'confirmed', confirmed_at = now() WHERE id = $1 AND status = 'preview' RETURNING id", [id]);
    if (!lock.rowCount) throw httpError(409, "ALREADY_CONFIRMED");
    const contracts: { id: string; code: string; currency: string; products: number }[] = [];
    for (const plan of plans) {
      if (!(await client.query("SELECT 1 FROM currencies WHERE code = $1 AND active", [plan.currency])).rowCount)
        throw httpError(400, "INVALID_TRANSFER_CONTRACT", { fields: { currency: "UNKNOWN_CURRENCY" } });
      const code = (plans.length === 1 ? base : base + "-" + plan.currency).slice(0, 40);
      const contract = (await client.query(
        `INSERT INTO transfer_contracts(owner_agency_id, dmc_contract_id, code, name, currency, valid_from, valid_to,
           cancellation_type, cancellation_policy, status, import_meta)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'draft',$10::jsonb) RETURNING id`,
        [imp.owner_agency_id, dmcContractId, code, name, plan.currency,
          plan.products.map(p => p.validFrom).sort()[0], plan.products.map(p => p.validTo).sort().at(-1),
          b.cancellationType, JSON.stringify(b.cancellationPolicy ?? {}),
          JSON.stringify({ source: "transfer_excel", importId: id, fileName: imp.file_name })])).rows[0];
      for (const p of plan.products) {
        await client.query(
          `INSERT INTO transfer_products(transfer_contract_id, from_point, to_point, vehicle_type, capacity, price_minor,
             price_basis, valid_from, valid_to, status, import_meta)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft',$10::jsonb)`,
          [contract.id, p.from, p.to, p.vehicleType, p.capacity, p.priceMinor, p.priceBasis, p.validFrom, p.validTo,
            JSON.stringify({ ...p.importMeta, importId: id })]);
      }
      contracts.push({ id: contract.id, code, currency: plan.currency, products: plan.products.length });
    }
    const out = { contracts };
    await client.query("UPDATE contract_imports SET result = $2 WHERE id = $1", [id, JSON.stringify(out)]);
    await audit(client, req.auth!.sub, imp.owner_agency_id, "transfer_import.confirmed", "contract_import", id,
      { targetAgencyId: imp.owner_agency_id, after: out });
    return out;
  }).catch((e: any) => {
    if (e?.code === "23505") throw httpError(409, "TRANSFER_CONTRACT_DUPLICATE");
    throw e;
  });
  res.json({ importId: id, ...result });
}));
