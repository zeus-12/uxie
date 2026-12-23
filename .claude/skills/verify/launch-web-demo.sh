#!/bin/sh
# Usage: launch-web-demo.sh <worktree> <port>
# Serves the web app for /demo, which is fully client-side. The env schema is skipped and the
# Liveblocks key is a dummy because /demo never talks to the server, the DB or Liveblocks.
set -eu
# A global ESBUILD_BINARY_PATH (e.g. from another app) breaks the repo's pinned esbuild.
unset ESBUILD_BINARY_PATH
WORKTREE=$(cd "${1:?worktree}" && pwd)
PORT=${2:?port}
if lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then echo "port $PORT is already in use" >&2; exit 1; fi
cd "$WORKTREE/apps/web"
SKIP_ENV_VALIDATION=1 NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_API_KEY=pk_dummy_for_demo exec pnpm exec next dev -p "$PORT"
