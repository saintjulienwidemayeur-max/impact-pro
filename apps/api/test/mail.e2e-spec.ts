import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, StaffRole } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { BrevoClient, type OutgoingMail } from '../src/mail/brevo.client';
import { setupApp } from '../src/setup-app';

const TOKEN = 'inbound-token-for-tests-0123456789';

describe('Mailbox (e2e)', () => {
  const prisma = new PrismaClient();
  const suffix = Date.now().toString(36);
  const domain = 'mail-test.example';
  const sent: OutgoingMail[] = [];
  const hooks: string[] = [];
  let app: INestApplication;
  let cookie = '';
  let csrf = '';

  const server = () => app.getHttpServer();
  const call = (method: 'get' | 'post' | 'patch' | 'put' | 'delete', url: string) => {
    const r = request(server())[method](`/api/v1/admin/mail${url}`).set('Cookie', cookie);
    return method === 'get' ? r : r.set('x-csrf-token', csrf);
  };
  const inbound = (over: Record<string, unknown> = {}, token = TOKEN) =>
    request(server())
      .post(`/api/v1/mail/webhooks/brevo?token=${token}`)
      .send({
        items: [
          {
            Uuid: [`u-${suffix}`],
            MessageId: `<in-${suffix}@client.example>`,
            From: { Name: 'Marie', Address: `marie-${suffix}@client.example` },
            To: [{ Address: `contact@reply.${domain}` }],
            Subject: 'Demande de tasses',
            RawHtmlBody: `<p>Bonjour ${'x'.repeat(150_000)}</p><script>alert(1)</script>`,
            Attachments: [{ Name: 'logo.png', ContentType: 'image/png', ContentLength: 3, DownloadToken: 'tok' }],
            ...over,
          },
        ],
      });

  beforeAll(async () => {
    Object.assign(process.env, { BREVO_API_KEY: 'test-key', MAIL_DOMAIN: domain, MAIL_INBOUND_TOKEN: TOKEN, PUBLIC_API_URL: 'http://localhost:4000' });
    const brevo = {
      send: async (m: OutgoingMail) => {
        sent.push(m);
        return { messageId: `out-${suffix}-${sent.length}@${domain}` };
      },
      createSender: async () => undefined,
      ensureInboundWebhook: async (d: string, url: string) => {
        hooks.push(`${d} ${url}`);
      },
      downloadInbound: async () => Buffer.from('png'),
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(BrevoClient).useValue(brevo).compile();
    app = setupApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    const email = `mail-${suffix}@example.com`;
    const res = await request(server()).post('/api/v1/auth/register').send({ fullName: 'Mail Admin', email, password: 'Cafe-Pwa-Nwa-2026!', acceptTerms: true });
    const pairs = (res.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]);
    cookie = pairs.join('; ');
    csrf = pairs.find((p) => p.startsWith('ip_csrf='))!.slice('ip_csrf='.length);
    await prisma.user.update({ where: { email }, data: { isStaff: true, staffRole: StaffRole.ADMIN } });
  });

  afterAll(async () => {
    await prisma.mailMessage.deleteMany({});
    await prisma.mailbox.deleteMany({});
    await prisma.$disconnect();
    await app.close();
    delete process.env.BREVO_API_KEY;
    delete process.env.MAIL_DOMAIN;
    delete process.env.MAIL_INBOUND_TOKEN;
    delete process.env.PUBLIC_API_URL;
  });

  it('refuses anonymous access and a wrong webhook token', async () => {
    expect((await request(server()).get('/api/v1/admin/mail/messages')).status).toBe(401);
    expect((await inbound({}, 'wrong')).status).toBe(401);
  });

  it('stores an inbound e-mail once, answers it in the same conversation and files the reply', async () => {
    expect((await inbound()).body.data).toEqual({ imported: 1 });
    expect((await inbound()).body.data).toEqual({ imported: 0 });

    const status = (await call('get', '/status')).body.data;
    expect(status).toMatchObject({ configured: true, receiving: true, unread: 1, fromAddress: `contact@${domain}` });

    const [row] = (await call('get', '/messages?folder=INBOX')).body.data;
    const msg = (await call('get', `/messages/${row.id}`)).body.data;
    expect(msg.attachments).toHaveLength(1);
    const file = await call('get', `/attachments/${msg.attachments[0].id}`);
    expect(file.headers['content-disposition']).toContain('attachment');

    const draft = (await call('post', '/drafts').send({ replyToId: row.id, to: [msg.fromAddress], subject: 'Re: Demande de tasses', text: 'Avec plaisir' })).body.data;
    await call('post', `/drafts/${draft.id}/attachments`).attach('file', Buffer.from('devis'), 'devis.txt').expect(201);
    const done = await call('post', `/drafts/${draft.id}/send`);
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ folder: 'SENT', threadKey: msg.threadKey });
    // The sign-up above also sends its verification e-mail: pick the reply.
    const reply = sent.find((m) => m.subject.startsWith('Re:'))!;
    expect(reply).toMatchObject({ from: { email: `contact@${domain}` }, replyTo: `contact@reply.${domain}`, inReplyTo: `in-${suffix}@client.example` });
    expect(reply.attachments).toHaveLength(1);
    expect((await call('post', `/drafts/${draft.id}/send`)).status).toBe(409);

    // The customer's answer joins the conversation through In-Reply-To.
    await inbound({ Uuid: [`u2-${suffix}`], MessageId: `<in2-${suffix}@client.example>`, InReplyTo: `<out-${suffix}-${sent.length}@${domain}>`, Attachments: [] });
    const again = (await call('get', `/messages/${row.id}`)).body.data;
    expect(again.thread).toHaveLength(2);
  });

  it('stores mail written to the public address, once even when posted twice', async () => {
    const mail = { MessageId: `<root-${suffix}@client.example>`, To: [{ Address: `contact@${domain}` }], Attachments: [] };
    expect((await inbound({ ...mail, Uuid: [`r1-${suffix}`] })).body.data).toEqual({ imported: 1 });
    expect((await inbound({ ...mail, Uuid: [`r2-${suffix}`] })).body.data).toEqual({ imported: 0 });
  });

  it('stars, archives, trashes and deletes; a deleted message is not imported again', async () => {
    const rows = (await call('get', '/messages?folder=INBOX')).body.data as { id: string }[];
    const first = rows[rows.length - 1].id;
    await call('patch', `/messages/${first}`).send({ starred: true, isRead: true }).expect(200);
    expect((await call('get', '/messages?folder=STARRED')).body.data).toHaveLength(1);
    await call('post', `/messages/${first}/archive`).expect(200);
    await call('post', `/messages/${first}/restore`).expect(200);
    expect((await call('delete', `/messages/${first}`)).status).toBe(409);
    await call('post', `/messages/${first}/trash`).expect(200);
    await call('delete', `/messages/${first}`).expect(204);
    expect((await inbound()).body.data).toEqual({ imported: 0 });
  });

  it('activates reception by registering the inbound webhook', async () => {
    await call('post', '/activate').expect(200);
    expect(hooks[0]).toContain(`reply.${domain} http`);
    expect(hooks[0]).toContain(`/api/v1/mail/webhooks/brevo?token=${TOKEN}`);
    expect(hooks[1]).toContain(`${domain} http`);
    expect(hooks[1]).toContain('&d=public');
  });

  it('keeps the notification subscription of a device', async () => {
    const key = await call('get', '/push/key');
    expect(key.body.data.publicKey.length).toBeGreaterThan(60);
    expect((await call('get', '/push/key')).body.data.publicKey).toBe(key.body.data.publicKey);
    await call('post', '/push/subscribe').send({ endpoint: 'http://insecure.example', p256dh: 'a', auth: 'b' }).expect(422);
    const endpoint = `https://push.example/${suffix}`;
    await call('post', '/push/subscribe').send({ endpoint, p256dh: 'a', auth: 'b' }).expect(204);
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(1);
    await call('post', '/push/unsubscribe').send({ endpoint }).expect(204);
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(0);
  });

  it('creates another mailbox', async () => {
    const res = await call('post', '/mailboxes').send({ name: 'Ventes', localPart: 'ventes', signature: 'Équipe ventes' });
    expect(res.status).toBe(201);
    expect(res.body.data.map((b: { address: string }) => b.address)).toContain(`ventes@${domain}`);
  });
});
