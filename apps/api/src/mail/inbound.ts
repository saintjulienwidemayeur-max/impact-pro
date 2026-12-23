/** Parsing of the JSON Brevo posts for inbound e-mails. Pure functions (same approach as the TOP Supplies inbox). */

export interface Address {
  name: string | null;
  address: string;
}

export interface InboundMail {
  key: string | null;
  messageId: string | null;
  inReplyTo: string | null;
  references: string[];
  from: Address;
  to: string[];
  cc: string[];
  /** Every address the mail was delivered to (To, Cc, forwarding headers). */
  recipients: string[];
  subject: string;
  text: string;
  html: string | null;
  attachments: { name: string; type: string; size: number; token: string | null }[];
  sentAt: Date | null;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Postgres rejects NUL characters; long values are capped. */
const clean = (v: unknown, max = 200_000): string => (typeof v === 'string' ? v.split('\u0000').join('').slice(0, max) : '');

/** Case-insensitive lookup of the first present key (Brevo's spelling is not guaranteed). */
function pick(o: unknown, ...names: string[]): unknown {
  if (!isObj(o)) return undefined;
  const keys = new Map(Object.keys(o).map((k) => [k.toLowerCase(), k]));
  for (const n of names) {
    const k = keys.get(n.toLowerCase());
    if (k !== undefined && o[k] !== null && o[k] !== '') return o[k];
  }
  return undefined;
}

export function parseAddress(v: unknown): Address | null {
  let name = '';
  let email = '';
  if (isObj(v)) {
    name = clean(pick(v, 'Name', 'DisplayName'), 200);
    email = clean(pick(v, 'Address', 'Email'), 300);
  } else if (typeof v === 'string') {
    const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(v);
    if (m) [name, email] = [m[1], m[2]];
    else email = v;
  }
  email = email.trim().toLowerCase();
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) && email.length <= 254 ? { name: name.trim() || null, address: email } : null;
}

const addresses = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).map(parseAddress).flatMap((a) => (a ? [a.address] : []));

const id = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/^<|>$/g, '').slice(0, 500) : null);

const header = (headers: unknown, name: string): string | null => {
  const v = pick(headers, name);
  const first = Array.isArray(v) ? v[0] : v;
  return typeof first === 'string' ? first : null;
};

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function parseInbound(body: unknown): InboundMail[] {
  const items = Array.isArray(body) ? body : ((pick(body, 'items') as unknown[] | undefined) ?? [body]);
  return (Array.isArray(items) ? items : []).filter(isObj).flatMap((raw) => {
    const from = parseAddress(pick(raw, 'From', 'Sender'));
    if (!from) return [];
    const headers = pick(raw, 'Headers');
    const uuid = pick(raw, 'Uuid', 'Id');
    const html = clean(pick(raw, 'RawHtmlBody', 'HtmlBody', 'Html'));
    const text = clean(pick(raw, 'RawTextBody', 'TextBody', 'Text')) || clean(pick(raw, 'ExtractedMarkdownMessage')) || htmlToText(html);
    const to = addresses(pick(raw, 'To'));
    const cc = addresses(pick(raw, 'Cc'));
    const forwarded = ['Delivered-To', 'X-Original-To', 'X-Forwarded-To', 'X-Envelope-To'].flatMap((h) => addresses(header(headers, h)));
    const files = pick(raw, 'Attachments');
    const sent = new Date(String(pick(raw, 'SentAtDate', 'Date') ?? ''));
    const messageId = id(pick(raw, 'MessageId', 'Message-Id')) ?? id(header(headers, 'Message-ID'));
    return [
      {
        key: (Array.isArray(uuid) ? String(uuid[0] ?? '') : typeof uuid === 'string' ? uuid : '') || messageId,
        messageId,
        inReplyTo: id(pick(raw, 'InReplyTo', 'In-Reply-To')) ?? id(header(headers, 'In-Reply-To')),
        references: (header(headers, 'References') ?? '').split(/\s+/).map(id).filter((x): x is string => x !== null).slice(0, 20),
        from,
        to,
        cc,
        recipients: [...new Set([...to, ...cc, ...forwarded])],
        subject: clean(pick(raw, 'Subject'), 500),
        text,
        html: html || null,
        attachments: (Array.isArray(files) ? files : []).filter(isObj).slice(0, 20).map((a) => ({
          name: clean(pick(a, 'Name', 'Filename'), 300) || 'piece-jointe',
          type: clean(pick(a, 'ContentType'), 100) || 'application/octet-stream',
          size: Number(pick(a, 'ContentLength', 'Size')) || 0,
          token: typeof pick(a, 'DownloadToken') === 'string' ? (pick(a, 'DownloadToken') as string) : null,
        })),
        sentAt: Number.isNaN(sent.getTime()) ? null : sent,
      },
    ];
  });
}
