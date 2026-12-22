/**
 * Single web service: API (NestJS), storefront and admin (Next.js) in ONE Node process on one port.
 *   /api/v1/**, /api/docs → API · /admin/** → admin · everything else → storefront
 * One process keeps memory low enough for small instances. Build first (see render.yaml).
 */
const http = require('node:http');
const path = require('node:path');
const { createRequire } = require('node:module');

const root = path.join(__dirname, '..');
const app = (name) => path.join(root, 'apps', name);
const from = (name) => createRequire(path.join(app(name), 'package.json'));

const port = Number(process.env.PORT || 4000);
const publicUrl = (process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`).replace(/\/$/, '');
process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.API_URL = process.env.API_URL || `http://127.0.0.1:${port}`; // server-side calls stay local
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS || publicUrl;
process.env.PUBLIC_API_URL = process.env.PUBLIC_API_URL || publicUrl;

const isApi = (url) => /^\/api\/(v1|docs)([/?-]|$)/.test(url);
const isAdmin = (url) => /^\/admin([/?]|$)/.test(url);

async function nextHandler(name) {
  const next = from(name)('next');
  const instance = next({ dev: false, dir: app(name) });
  await instance.prepare();
  return instance.getRequestHandler();
}

async function main() {
  const api = from('api');
  api('reflect-metadata');
  const { NestFactory } = api('@nestjs/core');
  const { AppModule } = api('./dist/app.module');
  const { setupApp } = api('./dist/setup-app');

  const nest = await NestFactory.create(AppModule, { bufferLogs: false });
  setupApp(nest);
  await nest.init();
  const apiHandler = nest.getHttpAdapter().getInstance();
  const storefront = await nextHandler('storefront');
  const admin = await nextHandler('admin');

  http
    .createServer((req, res) => {
      const url = req.url || '/';
      if (isApi(url)) return apiHandler(req, res);
      return (isAdmin(url) ? admin : storefront)(req, res);
    })
    .listen(port, () => console.log(`Impact Pro single service on :${port} (public URL ${publicUrl})`));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
