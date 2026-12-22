# Deploying Impact Pro on Render

`render.yaml` (repo root) is a Render Blueprint that creates **one** web service, `impact-pro`: API, storefront and admin in one Node process (`scripts/single-service.js`). `/api/v1/**` and `/api/docs` go to the API, `/admin/**` to the admin, everything else to the storefront. No URL needs to be typed in: they come from Render's `RENDER_EXTERNAL_URL`.

## Database on Supabase
Use Supabase → Connect → **Session pooler** URL (`postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`) as `DATABASE_URL`.
Do not use the Direct connection (IPv6 only; Render is IPv4) nor the Transaction pooler (port 6543; breaks Prisma migrations). URL-encode special characters in the password.
Supabase Storage is S3-compatible and can hold customer logos (`S3_ENDPOINT=https://<ref>.supabase.co/storage/v1/s3`, plus bucket and S3 access keys from Storage settings) — not yet tested.

## Steps
1. Render dashboard → **New → Blueprint** → this GitHub repo → pick the branch.
2. Fill the `sync: false` variables in the dashboard only (never in the repo): `DATABASE_URL`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` (≥ 12 characters), optionally `NEXT_PUBLIC_WHATSAPP_NUMBER`.
3. Check `/api/v1/health` (→ `database: up`), open `/`, then `/admin/login` (password change forced at first login).
4. Afterwards set `AUTO_SEED=false` and remove `ADMIN_BOOTSTRAP_PASSWORD`.

Local check: `sh scripts/build-single.sh` then `sh scripts/start-single.sh` (needs `DATABASE_URL`, `COOKIE_SECRET`).

## Limits of the free plan (read before going live)
- Free web services sleep after ~15 min idle (first request takes ~30–60 s).
- **No persistent disk**: uploaded logos in `/tmp/uploads` are lost on every restart/redeploy. For real customers use a paid instance with a **Disk** (set `UPLOAD_DIR` to its mount path) or S3-compatible storage (Cloudflare R2, Backblaze B2, AWS S3) via `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (the S3 path is implemented but not yet tested against a real bucket).
- Use Supabase backups (paid plans) or scheduled dumps for production data.

## Custom domain
Render → service → Settings → Custom Domains. Then set `CORS_ORIGINS`, `PUBLIC_API_URL` and `NEXT_PUBLIC_SITE_URL` to the new URL and redeploy.
