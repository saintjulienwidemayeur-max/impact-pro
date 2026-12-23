import { createHash, timingSafeEqual } from 'node:crypto';
import { Body, Controller, HttpCode, Inject, Post, Query, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { MailService } from './mail.service';

const sha = (v: string) => createHash('sha256').update(v).digest();

/** Brevo "inbound parsing" posts received e-mails here. Brevo cannot sign or log in: the URL carries a secret token. */
@ApiTags('mail-webhook')
@Controller('mail/webhooks')
@SkipThrottle()
export class MailWebhookController {
  constructor(
    private readonly mail: MailService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post('brevo')
  @HttpCode(200)
  async brevo(@Body() body: unknown, @Query('token') token?: string) {
    if (!this.env.MAIL_INBOUND_TOKEN) throw new ServiceUnavailableException({ code: 'MAIL_NOT_CONFIGURED', message: 'Webhook not configured' });
    if (typeof token !== 'string' || !timingSafeEqual(sha(token), sha(this.env.MAIL_INBOUND_TOKEN))) {
      throw new UnauthorizedException({ code: 'INVALID_TOKEN', message: 'Invalid token' });
    }
    return { imported: await this.mail.receive(body) };
  }
}
