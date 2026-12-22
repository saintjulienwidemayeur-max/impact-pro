#!/bin/sh
# Build the API, the storefront and the admin for the single web service (scripts/single-service.js).
set -e
cd "$(dirname "$0")/.."
export NEXT_PUBLIC_API_URL=/   # "/" = same origin as the pages
export NEXT_PUBLIC_SITE_URL="${NEXT_PUBLIC_SITE_URL:-${RENDER_EXTERNAL_URL:-http://localhost:4000}}"
pnpm install --frozen-lockfile --prod=false
pnpm --filter @impact-pro/api build
pnpm --filter @impact-pro/storefront build
ADMIN_BASE_PATH=/admin pnpm --filter @impact-pro/admin build
