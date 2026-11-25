/** Read the PDF Info dictionary (Title/Author/Subject/Keywords/…) without OS packages. */
export async function pdfInfo(buffer: Buffer | Uint8Array): Promise<Record<string, string>> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, disableFontFace: true }).promise;
  try {
    const { info } = await doc.getMetadata() as { info?: Record<string, unknown> };
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(info ?? {})) {
      if (value == null) continue;
      out[key] = value instanceof Date ? value.toISOString() : String(value);
    }
    return out;
  } finally { await doc.destroy(); }
}
