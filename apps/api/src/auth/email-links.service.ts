import { Inject, Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import type { EmailTokenPurpose, User } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { BrevoClient } from '../mail/brevo.client';
import { PrismaService } from '../prisma/prisma.service';
import { sha256Hex } from './session.service';

const HOUR_MS = 60 * 60 * 1000;
/** No more than one link a minute and five a day per account and purpose: an address must not be floodable. */
const COOLDOWN_MS = 60 * 1000;
const DAILY_LIMIT = 5;

const KINDS = {
  VERIFY_EMAIL: {
    ttl: 48 * HOUR_MS,
    path: '/verifier-email',
    subject: 'Confirmez votre adresse e-mail',
    intro: 'Un compte Impact Pro a été créé avec cette adresse. Confirmez-la en ouvrant ce lien (valable 48 heures) :',
  },
  RESET_PASSWORD: {
    ttl: HOUR_MS,
    path: '/reinitialiser-mot-de-passe',
    subject: 'Choisissez un nouveau mot de passe',
    intro: 'Vous avez demandé un nouveau mot de passe pour votre compte Impact Pro. Ouvrez ce lien (valable 1 heure) :',
  },
} as const;

const invalidLink = () => new UnprocessableEntityException({ code: 'LINK_INVALID', message: 'Ce lien n’est plus valide. Demandez-en un nouveau.' });

/** Single-use links sent by e-mail (address verification, password reset). Never filed in the mailbox: they are secrets. */
@Injectable()
export class EmailLinksService {
  private readonly logger = new Logger(EmailLinksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly brevo: BrevoClient,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Sends a fresh link. False when nothing was sent (mail not configured, limit reached, provider error). */
  async send(user: Pick<User, 'id' | 'email'>, purpose: EmailTokenPurpose): Promise<boolean> {
    const site = (this.env.SITE_URL ?? this.env.PUBLIC_API_URL)?.replace(/\/$/, '');
    if (!this.env.BREVO_API_KEY || !this.env.MAIL_DOMAIN || !site) return false;
    try {
      const recent = await this.prisma.emailToken.findMany({
        where: { userId: user.id, purpose, createdAt: { gt: new Date(Date.now() - 24 * HOUR_MS) } },
        select: { createdAt: true },
      });
      if (recent.length >= DAILY_LIMIT || recent.some((t) => t.createdAt.getTime() > Date.now() - COOLDOWN_MS)) return false;

      const kind = KINDS[purpose];
      const token = randomBytes(32).toString('base64url');
      await this.prisma.emailToken.create({ data: { userId: user.id, purpose, tokenHash: sha256Hex(token), expiresAt: new Date(Date.now() + kind.ttl) } });
      // The token travels in the fragment, so it never reaches the web server's request logs.
      const url = `${site}${kind.path}#token=${token}`;
      const address = `contact@${this.env.MAIL_DOMAIN}`;
      const ignore = 'Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.';
      await this.brevo.send({
        from: { name: this.env.MAIL_FROM_NAME, email: address },
        replyTo: address,
        to: [user.email],
        subject: kind.subject,
        text: `Bonjour,\n\n${kind.intro}\n${url}\n\n${ignore}\n\nImpact Pro — Votre marque, partout.`,
        html: `<p>Bonjour,</p><p>${kind.intro}</p><p><a href="${url}">${kind.subject}</a></p><p>${ignore}</p><p>Impact Pro — Votre marque, partout.</p>`,
      });
      return true;
    } catch (e) {
      this.logger.error(`${purpose} e-mail not sent: ${(e as Error).message}`);
      return false;
    }
  }

  /** The user of a still-valid link, without using it up. */
  async peek(token: string, purpose: EmailTokenPurpose): Promise<string> {
    const row = await this.prisma.emailToken.findUnique({ where: { tokenHash: sha256Hex(token) } });
    if (!row || row.purpose !== purpose || row.usedAt || row.expiresAt.getTime() <= Date.now()) throw invalidLink();
    return row.userId;
  }

  /** Uses the link (once, even under concurrency) and voids the other pending links of the same purpose. */
  async consume(token: string, purpose: EmailTokenPurpose): Promise<string> {
    const userId = await this.peek(token, purpose);
    const used = await this.prisma.emailToken.updateMany({ where: { tokenHash: sha256Hex(token), usedAt: null }, data: { usedAt: new Date() } });
    if (!used.count) throw invalidLink();
    await this.prisma.emailToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: new Date() } });
    return userId;
  }
}
