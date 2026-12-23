import { PushService } from './push.service';
import { Module } from '@nestjs/common';
import { StaffGuard } from '../admin/staff.guard';
import { AuthModule } from '../auth/auth.module';
import { MailDocumentMailer } from './mail-document-mailer';
import { MailWebhookController } from './mail-webhook.controller';
import { AdminMailController } from './mail.controller';
import { MailService } from './mail.service';
import { BrevoClient } from './brevo.client';

@Module({
  imports: [AuthModule],
  controllers: [AdminMailController, MailWebhookController],
  providers: [PushService, MailService, BrevoClient, MailDocumentMailer, StaffGuard],
  exports: [MailService, MailDocumentMailer],
})
export class MailModule {}
