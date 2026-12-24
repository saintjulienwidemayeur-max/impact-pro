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
// The custom domain (with and without www) must be allowed to send forms, besides the Render address.
const domain = process.env.SITE_DOMAIN || process.env.MAIL_DOMAIN;
const origins = [...(process.env.CORS_ORIGINS || '').split(','), publicUrl, ...(domain ? [`https://${domain}`, `https://www.${domain}`] : [])];
process.env.CORS_ORIGINS = [...new Set(origins.map((o) => o.trim()).filter(Boolean))].join(',');
process.env.PUBLIC_API_URL = process.env.PUBLIC_API_URL || publicUrl;
process.env.SITE_URL = process.env.SITE_URL || (domain ? `https://${domain}` : publicUrl);

const isApi = (url) => /^\/api\/(v1|docs)([/?-]|$)/.test(url);
const isAdmin = (url) => /^\/admin([/?]|$)/.test(url);

async function nextHandler(name) {
  const next = from(name)('next');
  const instance = next({ dev: false, dir: app(name) });
  await instance.prepare();
  return instance.getRequestHandler();
}

/**
 * Render's free instance sleeps after 15 minutes without incoming requests: the app calls its own public address every
 * 5 minutes (through Render's router, so it counts). Set KEEP_AWAKE=false to let it sleep.
 */
function keepAwake() {
  if (!process.env.RENDER_EXTERNAL_URL || process.env.KEEP_AWAKE === 'false') return;
  setInterval(async () => {
    try {
      const res = await fetch(`${publicUrl}/api/v1/health`, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) console.warn(`Keep-awake ping: HTTP ${res.status}`);
    } catch (err) {
      console.warn(`Keep-awake ping failed: ${err.message}`);
    }
  }, 5 * 60_000).unref();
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

  keepAwake();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
