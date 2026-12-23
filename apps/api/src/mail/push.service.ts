import { Injectable, Logger } from '@nestjs/common';
import { UserStatus, type StaffRole } from '@prisma/client';
import webpush from 'web-push';
import { hasPermission } from '../admin/rbac';
import { PrismaService } from '../prisma/prisma.service';

/** Web Push notifications of new e-mails, to the devices where a member of staff turned them on. */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private readonly prisma: PrismaService) {}

  async keys() {
    const found = await this.prisma.pushKeys.findUnique({ where: { id: 1 } });
    if (found) return found;
    const k = webpush.generateVAPIDKeys();
    return this.prisma.pushKeys.upsert({ where: { id: 1 }, create: { id: 1, ...k }, update: {} });
  }

  async subscribe(userId: string, sub: { endpoint: string; p256dh: string; auth: string }) {
    await this.prisma.pushSubscription.upsert({ where: { endpoint: sub.endpoint }, create: { userId, ...sub }, update: { userId, p256dh: sub.p256dh, auth: sub.auth } });
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  }

  /** Never throws: a failed notification must not lose the e-mail that triggered it. */
  async notify(message: { title: string; body: string }): Promise<void> {
    try {
      const subs = await this.prisma.pushSubscription.findMany();
      if (!subs.length) return;
      const users = await this.prisma.user.findMany({
        where: { id: { in: subs.map((s) => s.userId) }, isStaff: true, status: UserStatus.ACTIVE },
        select: { id: true, staffRole: true },
      });
      const allowed = new Set(users.filter((u) => hasPermission(u.staffRole as StaffRole, 'mail.read')).map((u) => u.id));
      const { publicKey, privateKey } = await this.keys();
      await Promise.all(
        subs
          .filter((s) => allowed.has(s.userId))
          .map((s) =>
            webpush
              .sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), {
                vapidDetails: { subject: 'mailto:contact@impactproonline.com', publicKey, privateKey },
                TTL: 24 * 3600,
                timeout: 10_000,
              })
              .catch(async (e: { statusCode?: number }) => {
                // The device unsubscribed or the app was removed.
                if (e.statusCode === 404 || e.statusCode === 410) await this.prisma.pushSubscription.deleteMany({ where: { id: s.id } });
                else this.logger.warn(`Push failed (${e.statusCode ?? 'network'})`);
              }),
          ),
      );
    } catch (e) {
      this.logger.warn(`Push failed: ${(e as Error).message}`);
    }
  }
}
