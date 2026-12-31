// Outbound email. Members get important money events (invitations, missed
// deposits, bank debits) by email as well as in-app.
//
// Transport: Resend's HTTP API when RESEND_API_KEY is set (plain fetch, no SDK).
// Without a key every message is kept in the `outboundEmails` queue (persisted
// like other state) with status QUEUED, so nothing is silently lost and an
// admin can see what would have gone out. Swap the transport by replacing
// `deliver()`.

export type OutboundEmailStatus = 'QUEUED' | 'SENT' | 'FAILED' | 'SKIPPED';

export interface OutboundEmail {
  id: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
  kind: string;
  /** Extra mail headers (e.g. List-Unsubscribe for savings tips). */
  headers?: Record<string, string>;
  status: OutboundEmailStatus;
  providerId?: string;
  error?: string;
  createdAt: string;
  sentAt?: string;
  /** Where a reply goes, when not to the sending address. */
  replyTo?: string;
}

let queue: OutboundEmail[] = [];
export const getOutboundEmails = () => queue;
export const setOutboundEmails = (docs: OutboundEmail[]) => { queue = docs; };

const MAX_QUEUE = 2000;
const SEND_TIMEOUT_MS = 10_000;

export function getMailerStatus() {
  return {
    configured: Boolean(process.env.RESEND_API_KEY),
    from: process.env.EMAIL_FROM || '',
    queued: queue.filter(e => e.status === 'QUEUED').length,
    failed: queue.filter(e => e.status === 'FAILED').length,
  };
}

function isEmail(v: unknown): v is string {
  return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

const DEFAULT_FOOTER = 'This message was sent because of activity on your account.';

/** A call-to-action button under the message (e.g. "Start or manage a pod"). */
export interface EmailCta {
  label: string;
  url: string;
  /** A short line above the button. */
  note?: string;
}

function ctaHtml(cta: EmailCta): string {
  // Table-based button: renders in Outlook and Gmail as well as Apple Mail.
  return `<div style="margin:24px 0 8px;padding:20px;background:#F1F5F9;border-radius:12px;text-align:center">
${cta.note ? `<p style="margin:0 0 14px;font-weight:600">${escapeHtml(cta.note)}</p>` : ''}<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center"><tr><td style="border-radius:10px;background:#005FB8">
<a href="${escapeHtml(cta.url)}" style="display:inline-block;padding:13px 26px;color:#ffffff;font-weight:700;text-decoration:none;border-radius:10px">${escapeHtml(cta.label)}</a>
</td></tr></table></div>`;
}

// Minimal HTML wrapper so plain-text bodies read well in mail clients. A
// footer's trailing URL becomes a link (e.g. "Unsubscribe: https://…").
function wrapHtml(subject: string, text: string, footer = DEFAULT_FOOTER, cta?: EmailCta): string {
  const paragraphs = text.split(/\n{2,}/).map(p => `<p style="margin:0 0 12px">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('') + (cta ? ctaHtml(cta) : '');
  // "… Unsubscribe: https://…" → "… Unsubscribe" with the word as the link.
  const m = footer.match(/^(.*?)(?:([A-Z][A-Za-z ]{1,30}):\s*)?(https?:\/\/\S+)$/s);
  const footerHtml = m
    ? `${escapeHtml(m[1])}<a href="${escapeHtml(m[3])}" style="color:#6b7280">${escapeHtml(m[2] || (m[3].length > 60 ? 'this link' : m[3]))}</a>`
    : escapeHtml(footer);
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#111827;max-width:560px;margin:0 auto;padding:24px">
<h2 style="font-size:18px;margin:0 0 16px">${escapeHtml(subject)}</h2>${paragraphs}
<p style="color:#6b7280;font-size:12px;margin-top:24px">MutualPool · ${footerHtml}</p>
</body></html>`;
}

async function deliver(mail: OutboundEmail): Promise<{ id?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error('mailer not configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html, ...(mail.headers ? { headers: mail.headers } : {}), ...(mail.replyTo ? { reply_to: mail.replyTo } : {}) }),
      signal: controller.signal,
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.message || body?.error || `Resend ${res.status}`);
    return { id: body?.id };
  } finally {
    clearTimeout(timer);
  }
}

// Fire-and-forget: never throws, never blocks the caller's response.
// footer: replaces the default footer line (shown in both the text and HTML).
// cta: a button under the message (a "Label: URL" line in the plain text).
export function sendEmail(input: { to: string | undefined | null; subject: string; text: string; kind: string; footer?: string; cta?: EmailCta; headers?: Record<string, string>; replyTo?: string; onChange?: () => void }): OutboundEmail | null {
  if (!isEmail(input.to)) return null;
  const ctaText = input.cta ? `\n\n${input.cta.note ? `${input.cta.note}\n` : ''}${input.cta.label}: ${input.cta.url}` : '';
  const mail: OutboundEmail = {
    id: `mail_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    to: input.to,
    subject: input.subject.slice(0, 200),
    text: `${input.text}${ctaText}${input.footer ? `\n\n--\n${input.footer}` : ''}`,
    html: wrapHtml(input.subject, input.text, input.footer, input.cta),
    kind: input.kind,
    ...(input.headers ? { headers: input.headers } : {}),
    ...(isEmail(input.replyTo) ? { replyTo: input.replyTo } : {}),
    status: 'QUEUED',
    createdAt: new Date().toISOString(),
  };
  queue.unshift(mail);
  if (queue.length > MAX_QUEUE) queue = queue.slice(0, MAX_QUEUE);

  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    console.log(`[mailer] queued (no provider configured): ${mail.kind} → ${mail.to}: ${mail.subject}`);
    input.onChange?.();
    return mail;
  }
  deliver(mail)
    .then(r => { mail.status = 'SENT'; mail.providerId = r.id; mail.sentAt = new Date().toISOString(); })
    .catch(err => { mail.status = 'FAILED'; mail.error = String(err?.message || err).slice(0, 300); console.error('[mailer] send failed:', mail.kind, mail.error); })
    .finally(() => input.onChange?.());
  return mail;
}
