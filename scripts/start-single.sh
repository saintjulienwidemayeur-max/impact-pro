#!/bin/sh
# Apply migrations, optionally seed the demo catalog, then serve everything from one process.
set -e
cd "$(dirname "$0")/.."
(
  cd apps/api
  pnpm exec prisma migrate deploy
  if [ "$AUTO_SEED" = "true" ]; then pnpm exec prisma db seed; fi
)
export ADMIN_BASE_PATH=/admin
exec node scripts/single-service.js
