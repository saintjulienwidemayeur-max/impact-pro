import { Module } from '@nestjs/common';
import { StaffGuard } from '../admin/staff.guard';
import { AuthModule } from '../auth/auth.module';
import { BillingSettingsController, ReportsController } from './billing-admin.controller';
import { BillingSettingsService } from './billing-settings.service';
import { BillingStatsProviderImpl } from './billing-stats.provider';
import { BillingStatsService } from './billing-stats.service';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { MailModule } from '../mail/mail.module';
import { MailDocumentMailer } from '../mail/mail-document-mailer';
import { NumberingService } from './numbering.service';
import { PdfService } from './pdf.service';
import { DOCUMENT_MAILER } from './ports/document-mailer.port';
import { PublicDocumentsController } from './public-documents.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [AuthModule, MailModule],
  // `documents/export.csv` is declared before `documents/:id` inside DocumentsController.
  controllers: [DocumentsController, BillingSettingsController, ReportsController, PublicDocumentsController],
  providers: [
    DocumentsService,
    BillingSettingsService,
    BillingStatsService,
    BillingStatsProviderImpl,
    ReportsService,
    NumberingService,
    PdfService,
    StaffGuard,
    // Throws MailNotConfiguredError while no mail provider is configured.
    { provide: DOCUMENT_MAILER, useExisting: MailDocumentMailer },
  ],
  exports: [DocumentsService, BillingSettingsService, BillingStatsService, BillingStatsProviderImpl, DOCUMENT_MAILER],
})
export class BillingModule {}
