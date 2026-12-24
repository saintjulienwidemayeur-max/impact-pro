import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { BrevoClient, type OutgoingMail } from '../src/mail/brevo.client';
import { setupApp } from '../src/setup-app';

const STRONG = 'Cafe-Pwa-Nwa-2026!';

describe('Account e-mails: verification and password reset (e2e)', () => {
  const prisma = new PrismaClient();
  const email = `links-${Date.now().toString(36)}@example.com`;
  const sent: OutgoingMail[] = [];
  let app: INestApplication;
  const server = () => app.getHttpServer();
  const post = (path: string, body: object) => request(server()).post(`/api/v1/auth/${path}`).send(body);
  const tokenOf = (m: OutgoingMail) => /#token=([\w-]+)/.exec(m.text)![1];
  const waitForMail = async (count: number) => {
    for (let i = 0; i < 50 && sent.length < count; i++) await new Promise((r) => setTimeout(r, 50));
    expect(sent).toHaveLength(count);
    return sent[count - 1];
  };

  beforeAll(async () => {
    Object.assign(process.env, { BREVO_API_KEY: 'test-key', MAIL_DOMAIN: 'mail-test.example', SITE_URL: 'https://shop.example', REGISTER_THROTTLE_LIMIT: '100', LOGIN_THROTTLE_LIMIT: '100' });
    const brevo = { send: async (m: OutgoingMail) => (sent.push(m), { messageId: 'x' }) };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(BrevoClient).useValue(brevo).compile();
    app = setupApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('sends a verification link at sign-up, usable once', async () => {
    await post('register', { fullName: 'Marie Joseph', email, password: STRONG, acceptTerms: true }).expect(201);
    const mail = await waitForMail(1);
    expect(mail.to).toEqual([email]);
    expect(mail.text).toContain('https://shop.example/verifier-email#token=');
    expect(mail.text).not.toContain('Marie');

    const token = tokenOf(mail);
    // A verification link cannot reset the password.
    await post('reset-password', { token, newPassword: STRONG + 'x' }).expect(422);
    await post('verify-email', { token }).expect(200);
    await post('verify-email', { token }).expect(422);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerified).not.toBeNull();
  });

  it('answers the same for unknown addresses and sends nothing', async () => {
    const res = await post('forgot-password', { email: `nobody-${email}` }).expect(200);
    expect(res.body.data).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 200));
    expect(sent).toHaveLength(1);
  });

  it('resets the password once, revokes sessions and limits repeated requests', async () => {
    const login = await post('login', { email, password: STRONG }).expect(200);
    const cookie = (login.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]).join('; ');

    await post('forgot-password', { email }).expect(200);
    const mail = await waitForMail(2);
    await post('forgot-password', { email }).expect(200);
    await new Promise((r) => setTimeout(r, 200));
    expect(sent).toHaveLength(2);

    const token = tokenOf(mail);
    await post('reset-password', { token, newPassword: 'short' }).expect(422);
    await post('reset-password', { token, newPassword: 'Nouvo-Modpas-2027!' }).expect(200);
    await post('reset-password', { token, newPassword: 'Yon-Lot-Modpas-2027!' }).expect(422);
    await post('login', { email, password: STRONG }).expect(401);
    await post('login', { email, password: 'Nouvo-Modpas-2027!' }).expect(200);
    const me = await request(server()).get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
    expect(me.body.data.user).toBeNull();
  });

  it('refuses an expired link', async () => {
    await prisma.emailToken.deleteMany({ where: { user: { email } } });
    await post('forgot-password', { email }).expect(200);
    const mail = await waitForMail(3);
    await prisma.emailToken.updateMany({ where: { user: { email } }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await post('reset-password', { token: tokenOf(mail), newPassword: 'Nouvo-Modpas-2028!' }).expect(422);
  });

  it('does not reset staff passwords by e-mail', async () => {
    await prisma.user.update({ where: { email }, data: { isStaff: true, staffRole: 'SALES' } });
    await prisma.emailToken.deleteMany({ where: { user: { email } } });
    await post('forgot-password', { email }).expect(200);
    await new Promise((r) => setTimeout(r, 200));
    expect(sent).toHaveLength(3);
  });
});
