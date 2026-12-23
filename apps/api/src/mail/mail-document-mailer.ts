import { Injectable, Logger } from '@nestjs/common';
import { MailNotConfiguredError, type DocumentMailInput, type DocumentMailer } from '../billing/ports/document-mailer.port';
import { MailService } from './mail.service';
import { BrevoClient } from './brevo.client';

/** Sends quotes / proformas / invoices through the mailbox, keeping a copy in « Envoyés ». */
@Injectable()
export class MailDocumentMailer implements DocumentMailer {
  private readonly logger = new Logger(MailDocumentMailer.name);

  constructor(
    private readonly mail: MailService,
    private readonly brevo: BrevoClient,
  ) {}

  async send(input: DocumentMailInput): Promise<{ messageId: string }> {
    if (!this.mail.configured) throw new MailNotConfiguredError();
    const { context, ...message } = input;
    const [box] = await this.mail.mailboxes();
    const sent = await this.brevo.send({ ...this.mail.sender(box), ...message });
    // The e-mail has left: failing to file the copy must not make the caller believe it was not sent.
    await this.mail
      .recordSent({ ...message, messageId: sent.messageId, customerId: context.customerId, authorId: context.actorId })
      .catch((e: Error) => this.logger.error(`Sent document e-mail could not be filed: ${e.message}`));
    return { messageId: sent.messageId ?? '' };
  }
}
