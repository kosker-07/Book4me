// S4-010a (#571): supplier credentials are encrypted at rest with AES-256-GCM.
// Key: SUPPLIER_SECRET_KEY (base64, exactly 32 bytes). Stored form: base64(iv[12] | tag[16] | ciphertext).
// Values are write-only: readSupplierCredentialInfo reports only whether a secret is configured.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Db } from "../ai/store";

export interface SupplierCredentials {
  apiKey: string;
  secret: string;
}

export interface SupplierCredentialInfo {
  supplier: string;
  configured: boolean;
  updatedAt: string | null;
}

function key(): Buffer {
  const raw = process.env.SUPPLIER_SECRET_KEY || "";
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new Error("SUPPLIER_SECRET_KEY must be base64 of exactly 32 bytes");
  return buf;
}

export function encryptCredentials(input: SupplierCredentials): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(input), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64");
}

export function decryptCredentials(stored: string): SupplierCredentials {
  const cipherKey = key();
  try {
    const buf = Buffer.from(stored, "base64");
    if (buf.length < 29) throw new Error("SHORT");
    const decipher = createDecipheriv("aes-256-gcm", cipherKey, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    const plain = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(plain) as Partial<SupplierCredentials> | null;
    if (typeof parsed?.apiKey !== "string" || typeof parsed?.secret !== "string") throw new Error("SHAPE");
    return { apiKey: parsed.apiKey, secret: parsed.secret };
  } catch {
    // The message never carries the stored value or the key (S4-010a).
    throw new Error("INVALID_SECRET");
  }
}

const iso = (value: unknown): string | null => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) return new Date(value).toISOString();
  return null;
};

const infoOf = (supplier: string, updatedAt: unknown): SupplierCredentialInfo => ({
  supplier,
  configured: true,
  updatedAt: iso(updatedAt),
});

export async function saveSupplierCredentials(
  db: Db,
  supplier: string,
  input: SupplierCredentials,
): Promise<SupplierCredentialInfo> {
  const values = {
    supplier,
    credentials_enc: encryptCredentials(input),
  };
  const { rows } = await db.query(
    `INSERT INTO supplier_credentials(supplier, credentials_enc, updated_at)
     VALUES($1,$2,now())
     ON CONFLICT (supplier) DO UPDATE
       SET credentials_enc = EXCLUDED.credentials_enc, updated_at = now()
     RETURNING supplier, updated_at`,
    [values.supplier, values.credentials_enc],
  );
  const row = rows[0];
  if (!row) throw new Error("CREDENTIALS_NOT_SAVED");
  return infoOf(String(row.supplier), row.updated_at);
}

export async function loadSupplierCredentials(db: Db, supplier: string): Promise<SupplierCredentials | null> {
  const { rows } = await db.query("SELECT credentials_enc FROM supplier_credentials WHERE supplier = $1", [supplier]);
  const row = rows[0];
  if (!row) return null;
  return decryptCredentials(String(row.credentials_enc));
}

export async function readSupplierCredentialInfo(db: Db, supplier: string): Promise<SupplierCredentialInfo> {
  const { rows } = await db.query("SELECT supplier, updated_at FROM supplier_credentials WHERE supplier = $1", [supplier]);
  const row = rows[0];
  if (!row) return { supplier, configured: false, updatedAt: null };
  return infoOf(String(row.supplier), row.updated_at);
}
