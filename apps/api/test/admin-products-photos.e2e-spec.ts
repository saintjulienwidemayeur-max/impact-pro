import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, StaffRole } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/setup-app';

/** 1×1 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('Admin products: categories, photos, delete (e2e)', () => {
  const prisma = new PrismaClient();
  const suffix = Date.now().toString(36);
  let app: INestApplication;
  let cookie = '';
  let csrf = '';
  const server = () => app.getHttpServer();
  const call = (method: 'get' | 'post' | 'patch' | 'delete', url: string) => {
    const r = request(server())[method](`/api/v1/admin${url}`).set('Cookie', cookie);
    return method === 'get' ? r : r.set('x-csrf-token', csrf);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = setupApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    const email = `photos-${suffix}@example.com`;
    const res = await request(server()).post('/api/v1/auth/register').send({ fullName: 'Photo Admin', email, password: 'Cafe-Pwa-Nwa-2026!', acceptTerms: true });
    const pairs = (res.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]);
    cookie = pairs.join('; ');
    csrf = pairs.find((p) => p.startsWith('ip_csrf='))!.slice('ip_csrf='.length);
    await prisma.user.update({ where: { email }, data: { isStaff: true, staffRole: StaffRole.ADMIN } });
  });

  afterAll(async () => {
    await prisma.product.deleteMany({ where: { slug: `objet-${suffix}` } });
    await prisma.category.deleteMany({ where: { slug: `categorie-${suffix}` } });
    await prisma.$disconnect();
    await app.close();
  });

  it('keeps a customer logo in the database', async () => {
    const up = await request(server()).post('/api/v1/uploads/logos').attach('file', PNG, 'logo.png').expect(201);
    expect(await prisma.storedObject.count({ where: { key: `logos/${up.body.data.id}` } })).toBe(1);
    const got = await request(server()).get(up.body.data.url).expect(200);
    expect(Buffer.from(got.body).equals(PNG)).toBe(true);
  });

  it('creates a category and a product, adds and removes photos, then deletes the product', async () => {
    const category = (await call('post', '/categories').send({ name: `Catégorie ${suffix}` }).expect(201)).body.data;
    expect(category.slug).toBe(`categorie-${suffix}`);
    const product = (await call('post', '/products').send({ name: 'Objet', slug: `objet-${suffix}`, categoryId: category.id, basePrice: '10.00' }).expect(201)).body.data;

    await call('post', `/products/${product.id}/photos`).attach('file', Buffer.from('<svg/>'), 'x.svg').expect(422);
    await call('post', `/products/${product.id}/photos`).attach('file', PNG, 'a.png').expect(201);
    const two = (await call('post', `/products/${product.id}/photos`).attach('file', PNG, 'b.png').expect(201)).body.data;
    expect(two.images).toHaveLength(2);
    expect(two.images[0]).toMatch(/^\/api\/v1\/catalog\/photos\/[a-z0-9]+\?w=1&h=1$/);

    const served = await request(server()).get(two.images[0]).expect(200);
    expect(served.headers['content-type']).toBe('image/png');

    const secondId = two.images[1].split('/').pop()!.split('?')[0];
    const reordered = (await call('post', `/products/${product.id}/photos/${secondId}/primary`).expect(200)).body.data;
    expect(reordered.images[0]).toBe(two.images[1]);
    const removed = (await call('delete', `/products/${product.id}/photos/${secondId}`).expect(200)).body.data;
    expect(removed.images).toEqual([two.images[0]]);

    await call('delete', `/products/${product.id}`).expect(204);
    await call('get', `/products/${product.id}`).expect(404);
    expect(await prisma.productPhoto.count({ where: { productId: product.id } })).toBe(0);
  });
});
