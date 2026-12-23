import { BadGatewayException, Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

const BASE = 'https://api.brevo.com/v3';

export interface OutgoingMail {
  from: { name: string; email: string };
  replyTo: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  html?: string;
  inReplyTo?: string | null;
  attachments?: { filename: string; content: Buffer }[];
}

/** Thin client of the Brevo REST API (only what the mailbox needs). */
@Injectable()
export class BrevoClient {
  private readonly logger = new Logger(BrevoClient.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  async send(mail: OutgoingMail): Promise<{ messageId: string | null }> {
    const list = (l?: string[]) => (l?.length ? l.map((email) => ({ email })) : undefined);
    const res = await this.call('/smtp/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: mail.from,
        replyTo: { email: mail.replyTo },
        to: list(mail.to),
        cc: list(mail.cc),
        bcc: list(mail.bcc),
        subject: mail.subject,
        textContent: mail.text || ' ',
        htmlContent: mail.html,
        headers: mail.inReplyTo ? { 'In-Reply-To': `<${mail.inReplyTo}>`, References: `<${mail.inReplyTo}>` } : undefined,
        attachment: mail.attachments?.length ? mail.attachments.map((a) => ({ name: a.filename, content: a.content.toString('base64') })) : undefined,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { messageId?: string };
    return { messageId: body.messageId?.replace(/^<|>$/g, '') ?? null };
  }

  /** Registers an address as a sender. "Already exists" is fine. */
  async createSender(name: string, email: string): Promise<void> {
    await this.call('/senders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email }) }, /exist|already/i);
  }

  /** Makes Brevo post the mail received on `domain` to `url`; an existing webhook for that domain is updated. */
  async ensureInboundWebhook(domain: string, url: string): Promise<void> {
    const res = await this.call('/webhooks?type=inbound', {}, /not found|no webhook|document/i);
    const body = (await res.json().catch(() => ({}))) as { webhooks?: { id: number; domain?: string }[] };
    const found = body.webhooks?.find((w) => w.domain === domain);
    const payload = { url, events: ['inboundEmailProcessed'], domain, description: 'Impact Pro - messagerie' };
    await this.call(found ? `/webhooks/${found.id}` : '/webhooks', {
      method: found ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(found ? payload : { ...payload, type: 'inbound' }),
    });
  }

  async downloadInbound(token: string): Promise<Buffer> {
    const res = await this.call(`/inbound/attachments/${encodeURIComponent(token)}`, {});
    return Buffer.from(await res.arrayBuffer());
  }

  private async call(path: string, init: RequestInit, tolerate?: RegExp): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(`${BASE}${path}`, {
        ...init,
        headers: { 'api-key': this.env.BREVO_API_KEY ?? '', ...(init.headers as Record<string, string> | undefined) },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      this.logger.error(`Brevo unreachable: ${(e as Error).message}`);
      throw new BadGatewayException({ code: 'MAIL_PROVIDER_ERROR', message: 'Le service e-mail est injoignable.' });
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (tolerate && (res.status === 400 || res.status === 404) && tolerate.test(body?.message ?? '')) return res;
      this.logger.error(`Brevo ${res.status} on ${path.split('/').slice(0, 3).join('/')}: ${body?.message ?? ''}`);
      throw new BadGatewayException({ code: 'MAIL_PROVIDER_ERROR', message: `Le service e-mail a refusé la demande${body?.message ? ` : ${body.message}` : ''}.` });
    }
    return res;
  }
}
