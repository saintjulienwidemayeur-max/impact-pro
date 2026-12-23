import type { AuthContext } from '../auth/auth.types';
import { CurrentAuth } from '../auth/current-auth.decorator';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req, Res, UnprocessableEntityException, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { RequirePermission, StaffGuard } from '../admin/staff.guard';
import { OriginGuard } from '../auth/guards';
import type { AuthedRequest } from '../auth/auth.types';
import { DraftDto, FlagsDto, ListMailQuery, MailboxDto, PushSubscribeDto, PushUnsubscribeDto } from './mail.dto';
import { PushService } from './push.service';
import { MailService, MAX_ATTACHMENT_BYTES } from './mail.service';

@ApiTags('admin-mail')
@Controller('admin/mail')
@UseGuards(OriginGuard, StaffGuard)
@SkipThrottle()
export class AdminMailController {
  constructor(
    private readonly mail: MailService,
    private readonly push: PushService,
  ) {}

  @Get('push/key')
  @RequirePermission('mail.read')
  async pushKey() {
    return { publicKey: (await this.push.keys()).publicKey };
  }

  @Post('push/subscribe')
  @HttpCode(204)
  @RequirePermission('mail.read')
  async subscribe(@Body() dto: PushSubscribeDto, @CurrentAuth() auth: AuthContext) {
    await this.push.subscribe(auth.user.id, dto);
  }

  @Post('push/unsubscribe')
  @HttpCode(204)
  @RequirePermission('mail.read')
  async unsubscribe(@Body() dto: PushUnsubscribeDto, @CurrentAuth() auth: AuthContext) {
    await this.push.unsubscribe(auth.user.id, dto.endpoint);
  }

  @Get('status')
  @RequirePermission('mail.read')
  status() {
    return this.mail.status();
  }

  @Get('messages')
  @RequirePermission('mail.read')
  list(@Query() q: ListMailQuery) {
    return this.mail.list(q);
  }

  @Get('messages/:id')
  @RequirePermission('mail.read')
  get(@Param('id') id: string) {
    return this.mail.get(id);
  }

  @Patch('messages/:id')
  @RequirePermission('mail.read')
  flags(@Param('id') id: string, @Body() dto: FlagsDto) {
    return this.mail.setFlags(id, dto);
  }

  @Post('messages/:id/archive')
  @HttpCode(200)
  @RequirePermission('mail.send')
  archive(@Param('id') id: string) {
    return this.mail.archive(id);
  }

  @Post('activate')
  @HttpCode(200)
  @RequirePermission('users.manage')
  activate() {
    return this.mail.activate();
  }

  @Post('mailboxes')
  @RequirePermission('users.manage')
  createMailbox(@Body() dto: MailboxDto) {
    if (!dto.localPart) throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'Validation failed', details: [{ field: 'localPart', messages: ['Adresse requise'] }] });
    return this.mail.createMailbox(dto);
  }

  @Put('mailboxes/:id')
  @RequirePermission('users.manage')
  updateMailbox(@Param('id') id: string, @Body() dto: MailboxDto) {
    return this.mail.updateMailbox(id, dto);
  }

  @Post('messages/:id/trash')
  @HttpCode(200)
  @RequirePermission('mail.send')
  trash(@Param('id') id: string) {
    return this.mail.trash(id);
  }

  @Post('messages/:id/restore')
  @HttpCode(200)
  @RequirePermission('mail.send')
  restore(@Param('id') id: string) {
    return this.mail.restore(id);
  }

  @Delete('messages/:id')
  @HttpCode(204)
  @RequirePermission('mail.send')
  destroy(@Param('id') id: string) {
    return this.mail.destroy(id);
  }

  @Post('drafts')
  @RequirePermission('mail.send')
  create(@Body() dto: DraftDto, @Req() req: AuthedRequest) {
    return this.mail.createDraft(dto, req.auth!.user.id);
  }

  @Put('drafts/:id')
  @RequirePermission('mail.send')
  update(@Param('id') id: string, @Body() dto: DraftDto) {
    return this.mail.updateDraft(id, dto);
  }

  @Post('drafts/:id/attachments')
  @RequirePermission('mail.send')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 } }))
  attach(@Param('id') id: string, @UploadedFile() file: Express.Multer.File) {
    return this.mail.addAttachment(id, file);
  }

  @Delete('drafts/:id/attachments/:attachmentId')
  @RequirePermission('mail.send')
  detach(@Param('id') id: string, @Param('attachmentId') attachmentId: string) {
    return this.mail.removeAttachment(id, attachmentId);
  }

  @Post('drafts/:id/send')
  @HttpCode(200)
  @RequirePermission('mail.send')
  send(@Param('id') id: string) {
    return this.mail.sendDraft(id);
  }

  @Get('attachments/:id')
  @RequirePermission('mail.read')
  async attachment(@Param('id') id: string, @Res() res: Response) {
    const { filename, content } = await this.mail.attachment(id);
    // Always a download, never rendered: the file comes from an unknown sender.
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(content);
  }
}
