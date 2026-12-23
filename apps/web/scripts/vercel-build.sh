#!/usr/bin/env bash
set -euo pipefail

pnpm exec next build

# Last, so a build that fails never leaves the database ahead of the live code.
if [ "${VERCEL_ENV:-}" = "production" ]; then
  pnpm exec prisma migrate deploy
fi
