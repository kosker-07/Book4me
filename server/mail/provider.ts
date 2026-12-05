// Mail provider abstraction. Only Resend is implemented (plain fetch, no extra package).
export interface OutgoingMail {
  from: { address: string; name: string };
  replyTo: string | null;
  to: string;
  subject: string;
  html: string;
  text: string;
}
export interface MailProvider { send(mail: OutgoingMail, idempotencyKey: string): Promise<{ id: string }> }

export class MailProviderError extends Error {
  constructor(message: string, readonly retryable: boolean) { super(message); }
}

type FetchLike = typeof fetch;
const RESEND_API = "https://api.resend.com";

export class ResendProvider implements MailProvider {
  constructor(private apiKey: string, private fetchImpl: FetchLike = fetch) {}

  async send(mail: OutgoingMail, idempotencyKey: string): Promise<{ id: string }> {
    const response = await this.fetchImpl(`${RESEND_API}/emails`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json", "idempotency-key": idempotencyKey },
      body: JSON.stringify({
        from: `${mail.from.name.replace(/[<>"\r\n]/g, "")} <${mail.from.address}>`,
        to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text,
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {})
      })
    });
    if (!response.ok) {
      // 4xx (except 408/409/429) will not succeed on retry; 5xx and rate limits will.
      const retryable = response.status >= 500 || [408, 409, 429].includes(response.status);
      throw new MailProviderError(`RESEND_${response.status}`, retryable);
    }
    const body = await response.json() as { id?: string };
    if (!body.id) throw new MailProviderError("RESEND_NO_ID", true);
    return { id: body.id };
  }
}

export interface ReceivedEmail { text: string | null; html: string | null; messageId: string | null; attachments: ReceivedAttachment[]; headers: Record<string, string> }
export interface ReceivedAttachment { filename: string; contentType: string; size: number; downloadUrl: string }

// Provider-computed authentication results (Resend Receiving API: body.authentication). Resend documents
// string statuses for SPF/DKIM/DMARC: 'pass' | 'fail' | 'gray' | 'processing_failed' | 'unknown'. Results
// come from the receiving mail server, not the message headers, so the sender can't forge them. A passing
// result is the provider-computed, From-aligned signal (DMARC pass implies alignment); missing or null
// authentication -> fail closed (unverified).
export interface Authentication { spf?: string; dkim?: string; dmarc?: string }

export interface ReceivedEmail { text: string | null; html: string | null; messageId: string | null; attachments: ReceivedAttachment[]; headers: Record<string, string>; authentication: Authentication | undefined }

/** Webhooks carry metadata only; the body and attachment list are fetched with the Receiving API.
 *  Endpoint paths follow Resend's Receiving API; verify against the live API before production use. */
export async function fetchReceivedEmail(apiKey: string, emailId: string, fetchImpl: FetchLike = fetch): Promise<ReceivedEmail> {
  const authHeaders = { authorization: `Bearer ${apiKey}` };
  const response = await fetchImpl(`${RESEND_API}/emails/receiving/${encodeURIComponent(emailId)}`, { headers: authHeaders });
  if (!response.ok) throw new MailProviderError(`RESEND_RECEIVE_${response.status}`, response.status >= 500 || response.status === 429);
  const body = await response.json() as any;
  // Resend returns headers as a map (name -> value), not an array of {name, value} objects.
  const respHeaders: Record<string, string> = {};
  const rawHeaders = body?.headers;
  if (Array.isArray(rawHeaders)) {
    for (const h of rawHeaders) {
      if (h && typeof h.name === "string" && typeof h.value === "string")
        respHeaders[String(h.name).toLowerCase()] = String(h.value);
    }
  } else if (rawHeaders && typeof rawHeaders === "object") {
    for (const [name, value] of Object.entries(rawHeaders)) {
      if (typeof value === "string") respHeaders[name.toLowerCase()] = value;
    }
  }
  const authentication: Authentication | undefined = body?.authentication && typeof body.authentication === "object" && !Array.isArray(body.authentication) ? body.authentication : undefined;
  const list = await fetchImpl(`${RESEND_API}/emails/receiving/${encodeURIComponent(emailId)}/attachments`, { headers: authHeaders });
  // A failed attachment listing must not look like "no attachments": the inbox row is marked failed instead.
  if (!list.ok) throw new MailProviderError(`RESEND_ATTACHMENTS_${list.status}`, list.status >= 500 || response.status === 429);
  const attachments: ReceivedAttachment[] = [];
  {
    const parsed = await list.json() as any;
    for (const a of (parsed?.data ?? [])) {
      if (a && typeof a.filename === "string" && typeof a.download_url === "string")
        attachments.push({ filename: a.filename, contentType: String(a.content_type || "application/octet-stream"), size: Number(a.size) || 0, downloadUrl: a.download_url });
    }
  }
  return { text: typeof body.text === "string" ? body.text : null, html: typeof body.html === "string" ? body.html : null, messageId: typeof body.message_id === "string" ? body.message_id : null, attachments, headers: respHeaders, authentication };
}
