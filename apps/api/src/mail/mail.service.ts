import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { MailDirection, MailFolder, type Prisma } from '@prisma/client';
import { pageMeta, skipTake } from '../common/pagination';
import { Paginated } from '../common/response.interceptor';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { BrevoClient } from './brevo.client';
import { PushService } from './push.service';
import { parseInbound, type InboundMail } from './inbound';
import type { DraftDto, FlagsDto, ListMailQuery, MailboxDto } from './mail.dto';

/** Files above this size are not stored (received) or accepted (sent). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;

const ATTACHMENT_META = { id: true, filename: true, contentType: true, size: true } as const;

const snippetOf = (text?: string | null, html?: string | null): string =>
  (text || (html ?? '').replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 160);

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly brevo: BrevoClient,
    private readonly push: PushService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  get configured(): boolean {
    return Boolean(this.env.BREVO_API_KEY && this.env.MAIL_DOMAIN);
  }

  requireConfigured(): void {
    if (!this.configured) throw new ServiceUnavailableException({ code: 'MAIL_NOT_CONFIGURED', message: "Le service d'e-mail n'est pas configuré." });
  }

  private get inboundDomain(): string {
    return this.env.MAIL_INBOUND_DOMAIN ?? `reply.${this.env.MAIL_DOMAIN}`;
  }

  private addressOf(localPart: string): string {
    return `${localPart}@${this.env.MAIL_DOMAIN ?? ''}`;
  }

  /** Mailboxes with their addresses; « contact@ » is created the first time. */
  async mailboxes() {
    let rows = await this.prisma.mailbox.findMany({ orderBy: { createdAt: 'asc' } });
    if (!rows.length) {
      await this.prisma.mailbox.createMany({ data: [{ name: 'Contact', localPart: 'contact' }], skipDuplicates: true });
      rows = await this.prisma.mailbox.findMany({ orderBy: { createdAt: 'asc' } });
    }
    return rows.map((r) => ({ id: r.id, name: r.name, localPart: r.localPart, signature: r.signature, address: this.addressOf(r.localPart) }));
  }

  async createMailbox(dto: MailboxDto) {
    this.requireConfigured();
    const localPart = dto.localPart!.toLowerCase();
    if (await this.prisma.mailbox.findUnique({ where: { localPart } })) throw new ConflictException({ code: 'CONFLICT', message: 'Cette adresse existe déjà' });
    await this.brevo.createSender(dto.name, this.addressOf(localPart));
    await this.prisma.mailbox.create({ data: { name: dto.name, localPart, signature: dto.signature ?? '' } });
    return this.mailboxes();
  }

  async updateMailbox(id: string, dto: MailboxDto) {
    const done = await this.prisma.mailbox.updateMany({ where: { id }, data: { name: dto.name, signature: dto.signature } });
    if (!done.count) throw new NotFoundException({ code: 'MAILBOX_NOT_FOUND', message: 'Boîte introuvable' });
    return this.mailboxes();
  }

  /** Registers the sender addresses and the inbound webhook in Brevo, so nobody has to do it by hand. */
  async activate() {
    this.requireConfigured();
    if (!this.env.MAIL_INBOUND_TOKEN) throw new ServiceUnavailableException({ code: 'MAIL_NOT_CONFIGURED', message: 'MAIL_INBOUND_TOKEN est absent.' });
    const publicUrl = this.env.PUBLIC_API_URL;
    if (!publicUrl) throw new ServiceUnavailableException({ code: 'MAIL_NOT_CONFIGURED', message: 'PUBLIC_API_URL est absent.' });
    for (const box of await this.mailboxes()) await this.brevo.createSender(box.name, box.address);
    const url = `${publicUrl.replace(/\/$/, '')}/api/v1/mail/webhooks/brevo?token=${encodeURIComponent(this.env.MAIL_INBOUND_TOKEN)}`;
    await this.brevo.ensureInboundWebhook(this.inboundDomain, url);
    const domains = [this.inboundDomain];
    // The public domain itself (contact@MAIL_DOMAIN). Brevo may refuse it: answers on the subdomain must keep working.
    let refused: string | null = null;
    const publicDomain = this.env.MAIL_DOMAIN!;
    if (publicDomain !== this.inboundDomain) {
      try {
        await this.brevo.ensureInboundWebhook(publicDomain, `${url}&d=public`);
        domains.push(publicDomain);
      } catch (e) {
        refused = (e as Error).message;
      }
    }
    return { domains, refused };
  }

  async status() {
    const [unread, drafts, mailboxes] = await Promise.all([this.unread(), this.prisma.mailMessage.count({ where: { folder: MailFolder.DRAFT } }), this.mailboxes()]);
    return {
      configured: this.configured,
      receiving: this.configured && Boolean(this.env.MAIL_INBOUND_TOKEN),
      provider: this.configured ? 'Brevo' : null,
      fromAddress: this.configured ? mailboxes[0]?.address : null,
      unread,
      drafts,
      mailboxes,
    };
  }

  unread(): Promise<number> {
    return this.prisma.mailMessage.count({ where: { folder: MailFolder.INBOX, isRead: false } });
  }

  async list(q: ListMailQuery) {
    // « Suivis » crosses the folders.
    const where: Prisma.MailMessageWhereInput =
      q.folder === 'STARRED' ? { starred: true, folder: { notIn: [MailFolder.TRASH, MailFolder.DELETED] } } : { folder: q.folder ?? MailFolder.INBOX };
    if (q.mailboxId) where.mailboxId = q.mailboxId;
    if (q.unread === 'true') where.isRead = false;
    if (q.q) {
      const contains = { contains: q.q, mode: 'insensitive' as const };
      where.OR = [{ subject: contains }, { fromAddress: contains }, { fromName: contains }, { text: contains }, { to: { has: q.q.toLowerCase() } }];
    }
    const [rows, total] = await Promise.all([
      this.prisma.mailMessage.findMany({
        where,
        orderBy: { date: 'desc' },
        ...skipTake(q),
        select: { id: true, folder: true, direction: true, fromAddress: true, fromName: true, to: true, subject: true, snippet: true, isRead: true, starred: true, date: true, _count: { select: { attachments: true } } },
      }),
      this.prisma.mailMessage.count({ where }),
    ]);
    return new Paginated(rows.map(({ _count, ...r }) => ({ ...r, attachmentCount: _count.attachments })), pageMeta(q, total));
  }

  async get(id: string) {
    const row = await this.prisma.mailMessage.findFirst({ where: { id, folder: { not: MailFolder.DELETED } }, include: { attachments: { select: ATTACHMENT_META } } });
    if (!row) throw new NotFoundException({ code: 'MAIL_NOT_FOUND', message: 'Message introuvable' });
    const customer = row.customerId ? await this.prisma.customer.findUnique({ where: { id: row.customerId }, select: { id: true, fullName: true } }) : null;
    const thread = await this.prisma.mailMessage.findMany({
      where: { threadKey: row.threadKey, id: { not: row.id }, folder: { notIn: [MailFolder.TRASH, MailFolder.DELETED, MailFolder.DRAFT] } },
      orderBy: { date: 'asc' },
      take: 50,
      select: { id: true, direction: true, fromAddress: true, fromName: true, date: true, snippet: true, subject: true },
    });
    return { ...row, customer, thread };
  }

  async setFlags(id: string, dto: FlagsDto) {
    await this.get(id);
    await this.prisma.mailMessage.update({ where: { id }, data: { isRead: dto.isRead, starred: dto.starred } });
    return this.get(id);
  }

  async archive(id: string) {
    const m = await this.get(id);
    if (m.folder !== MailFolder.INBOX && m.folder !== MailFolder.SENT) throw new ConflictException({ code: 'INVALID_STATE', message: 'Ce message ne peut pas être archivé' });
    await this.prisma.mailMessage.update({ where: { id }, data: { folder: MailFolder.ARCHIVE, prevFolder: m.folder } });
    return this.get(id);
  }

  async trash(id: string) {
    const m = await this.get(id);
    if (m.folder !== MailFolder.TRASH) await this.prisma.mailMessage.update({ where: { id }, data: { folder: MailFolder.TRASH, prevFolder: m.folder } });
    return this.get(id);
  }

  async restore(id: string) {
    const m = await this.get(id);
    if (m.folder !== MailFolder.TRASH && m.folder !== MailFolder.ARCHIVE) throw new ConflictException({ code: 'INVALID_STATE', message: 'Rien à restaurer' });
    await this.prisma.mailMessage.update({ where: { id }, data: { folder: m.prevFolder ?? MailFolder.INBOX, prevFolder: null } });
    return this.get(id);
  }

  async destroy(id: string): Promise<void> {
    const m = await this.get(id);
    if (m.folder !== MailFolder.TRASH && m.folder !== MailFolder.DRAFT) throw new ConflictException({ code: 'INVALID_STATE', message: 'Mettez d’abord le message à la corbeille' });
    await this.prisma.$transaction([
      this.prisma.mailAttachment.deleteMany({ where: { mailId: id } }),
      this.prisma.mailMessage.update({ where: { id }, data: { folder: MailFolder.DELETED, to: [], cc: [], bcc: [], subject: '', text: null, html: null, snippet: '', starred: false, customerId: null } }),
    ]);
  }

  // ---------------- drafts & sending ----------------

  private draftData(dto: DraftDto) {
    const lower = (l?: string[]) => l?.map((a) => a.trim().toLowerCase());
    return { mailboxId: dto.mailboxId, to: lower(dto.to), cc: lower(dto.cc), bcc: lower(dto.bcc), subject: dto.subject, text: dto.text, snippet: dto.text === undefined ? undefined : snippetOf(dto.text) };
  }

  async createDraft(dto: DraftDto, authorId: string) {
    const source = dto.replyToId || dto.forwardOfId ? await this.get((dto.replyToId ?? dto.forwardOfId)!) : null;
    const files = dto.forwardOfId ? await this.prisma.mailAttachment.findMany({ where: { mailId: dto.forwardOfId } }) : [];
    const data = this.draftData(dto);
    const boxes = await this.mailboxes();
    const box = boxes.find((b) => b.id === (dto.mailboxId ?? source?.mailboxId)) ?? boxes[0];
    const row = await this.prisma.mailMessage.create({
      data: {
        ...data,
        to: data.to ?? [],
        cc: data.cc ?? [],
        bcc: data.bcc ?? [],
        folder: MailFolder.DRAFT,
        direction: MailDirection.OUT,
        mailboxId: box.id,
        fromAddress: box.address,
        fromName: this.env.MAIL_FROM_NAME,
        threadKey: dto.replyToId && source ? source.threadKey : randomUUID(),
        inReplyTo: dto.replyToId ? source?.messageId : null,
        isRead: true,
        authorId,
        attachments: { create: files.map((f) => ({ filename: f.filename, contentType: f.contentType, size: f.size, content: f.content })) },
      },
    });
    return this.get(row.id);
  }

  private async draft(id: string) {
    const m = await this.get(id);
    if (m.folder !== MailFolder.DRAFT) throw new ConflictException({ code: 'INVALID_STATE', message: 'Ce message n’est pas un brouillon' });
    return m;
  }

  async updateDraft(id: string, dto: DraftDto) {
    await this.draft(id);
    await this.prisma.mailMessage.update({ where: { id }, data: this.draftData(dto) });
    return this.get(id);
  }

  async addAttachment(id: string, file: { originalname: string; mimetype: string; size: number; buffer: Buffer }) {
    const m = await this.draft(id);
    if (m.attachments.reduce((n, a) => n + a.size, 0) + file.size > MAX_TOTAL_BYTES) {
      throw new UnprocessableEntityException({ code: 'ATTACHMENTS_TOO_LARGE', message: 'Les pièces jointes dépassent 25 Mo au total' });
    }
    // Multer decodes file names as latin1; browsers send UTF-8.
    const filename = Buffer.from(file.originalname, 'latin1').toString('utf8');
    await this.prisma.mailAttachment.create({ data: { mailId: id, filename, contentType: file.mimetype, size: file.size, content: Uint8Array.from(file.buffer) } });
    return this.get(id);
  }

  async removeAttachment(id: string, attachmentId: string) {
    await this.draft(id);
    await this.prisma.mailAttachment.deleteMany({ where: { id: attachmentId, mailId: id } });
    return this.get(id);
  }

  async attachment(id: string) {
    const a = await this.prisma.mailAttachment.findUnique({ where: { id } });
    if (!a?.content) throw new NotFoundException({ code: 'ATTACHMENT_NOT_FOUND', message: 'Pièce jointe indisponible' });
    return { filename: a.filename, content: Buffer.from(a.content) };
  }

  async sendDraft(id: string) {
    this.requireConfigured();
    const m = await this.draft(id);
    if (!m.to.length) throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'Validation failed', details: [{ field: 'to', messages: ['Ajoutez au moins un destinataire'] }] });
    const claimed = await this.prisma.mailMessage.updateMany({ where: { id, folder: MailFolder.DRAFT, sending: false }, data: { sending: true } });
    if (!claimed.count) throw new ConflictException({ code: 'INVALID_STATE', message: 'Envoi déjà en cours' });
    const boxes = await this.mailboxes();
    const box = boxes.find((b) => b.id === m.mailboxId) ?? boxes[0];
    let messageId: string | null;
    try {
      const files = await this.prisma.mailAttachment.findMany({ where: { mailId: id } });
      ({ messageId } = await this.brevo.send({
        ...this.sender(box),
        to: m.to,
        cc: m.cc,
        bcc: m.bcc,
        subject: m.subject || '(sans objet)',
        text: m.text ?? '',
        inReplyTo: m.inReplyTo,
        attachments: files.filter((f) => f.content).map((f) => ({ filename: f.filename, content: Buffer.from(f.content!) })),
      }));
    } catch (e) {
      await this.prisma.mailMessage.update({ where: { id }, data: { sending: false } });
      throw e;
    }
    const customer = await this.prisma.customer.findUnique({ where: { email: m.to[0] }, select: { id: true } });
    await this.prisma.mailMessage.update({
      where: { id },
      data: { folder: MailFolder.SENT, sending: false, messageId, date: new Date(), mailboxId: box.id, fromAddress: box.address, fromName: this.env.MAIL_FROM_NAME, customerId: customer?.id ?? null },
    });
    return this.get(id);
  }

  /** Sender of one mailbox: mail goes out from its address, answers come back to the inbound subdomain. */
  sender(box: { localPart: string; address: string }) {
    return { from: { name: this.env.MAIL_FROM_NAME, email: box.address }, replyTo: `${box.localPart}@${this.inboundDomain}` };
  }

  /** Keeps a copy in « Envoyés » of a mail sent by another module (billing documents). */
  async recordSent(input: {
    messageId: string | null;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    text: string;
    customerId?: string;
    authorId?: string;
    attachments: { filename: string; content: Buffer; contentType: string }[];
  }): Promise<void> {
    const [box] = await this.mailboxes();
    await this.prisma.mailMessage.create({
      data: {
        threadKey: randomUUID(),
        mailboxId: box.id,
        folder: MailFolder.SENT,
        direction: MailDirection.OUT,
        messageId: input.messageId,
        fromAddress: box.address,
        fromName: this.env.MAIL_FROM_NAME,
        to: input.to.map((a) => a.toLowerCase()),
        cc: input.cc ?? [],
        bcc: input.bcc ?? [],
        subject: input.subject,
        text: input.text,
        snippet: snippetOf(input.text),
        isRead: true,
        customerId: input.customerId,
        authorId: input.authorId,
        attachments: { create: input.attachments.map((a) => ({ filename: a.filename, contentType: a.contentType, size: a.content.length, content: Uint8Array.from(a.content) })) },
      },
    });
  }

  // ---------------- receiving ----------------

  async receive(body: unknown): Promise<number> {
    this.requireConfigured();
    let imported = 0;
    for (const mail of parseInbound(body)) if (await this.store(mail)) imported++;
    return imported;
  }

  private async store(mail: InboundMail): Promise<boolean> {
    const providerId = `in:${mail.key ?? `${mail.from.address}|${mail.sentAt?.toISOString()}|${mail.subject}`}`;
    if (await this.prisma.mailMessage.findUnique({ where: { providerId }, select: { id: true } })) return false;
    // One e-mail written to both domains is posted twice.
    if (mail.messageId && (await this.prisma.mailMessage.findFirst({ where: { messageId: mail.messageId, direction: MailDirection.IN }, select: { id: true } }))) return false;

    const boxes = await this.mailboxes();
    const box =
      boxes.find((b) => mail.recipients.includes(b.address)) ??
      boxes.find((b) => mail.recipients.includes(`${b.localPart}@${this.inboundDomain}`));
    const refs = [mail.inReplyTo, ...mail.references].filter((x): x is string => x !== null);
    const parent = refs.length ? await this.prisma.mailMessage.findFirst({ where: { messageId: { in: refs } }, orderBy: { date: 'desc' }, select: { threadKey: true, mailboxId: true } }) : null;

    const files: { filename: string; contentType: string; size: number; content: Uint8Array<ArrayBuffer> | null }[] = [];
    for (const a of mail.attachments) {
      let content: Uint8Array<ArrayBuffer> | null = null;
      if (a.token && a.size <= MAX_ATTACHMENT_BYTES) {
        // A file that cannot be fetched must not lose the message: its name is kept.
        content = await this.brevo.downloadInbound(a.token).then((b) => Uint8Array.from(b)).catch(() => null);
      }
      files.push({ filename: a.name, contentType: a.type, size: a.size, content });
    }
    const customer = await this.prisma.customer.findUnique({ where: { email: mail.from.address }, select: { id: true } });
    const now = new Date();
    try {
      await this.prisma.mailMessage.create({
        data: {
          folder: MailFolder.INBOX,
          direction: MailDirection.IN,
          providerId,
          threadKey: parent?.threadKey ?? randomUUID(),
          mailboxId: box?.id ?? parent?.mailboxId ?? boxes[0].id,
          fromAddress: mail.from.address,
          fromName: mail.from.name,
          to: mail.to,
          cc: mail.cc,
          bcc: [],
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
          snippet: snippetOf(mail.text, mail.html),
          messageId: mail.messageId,
          inReplyTo: mail.inReplyTo,
          customerId: customer?.id,
          date: mail.sentAt && mail.sentAt <= now ? mail.sentAt : now,
          attachments: { create: files },
        },
      });
    } catch (e) {
      // Brevo retries: the same message can arrive twice at once.
      if ((e as { code?: string }).code === 'P2002') return false;
      throw e;
    }
    this.logger.log('Inbound e-mail stored');
    // Not awaited: Brevo must get its answer quickly.
    void this.push.notify({ title: mail.from.name || mail.from.address, body: mail.subject || '(sans objet)' });
    return true;
  }
}
