#!/bin/sh
# Usage: launch-desktop.sh <worktree> <cdp-port> <inspect-port> <user-data-dir> [dev|prod]
# Runs the desktop app on a throwaway profile with a renderer CDP port and a main-process inspector.
set -eu
# A global ESBUILD_BINARY_PATH (e.g. from another app) breaks the repo's pinned esbuild.
unset ESBUILD_BINARY_PATH
WORKTREE=$(cd "${1:?worktree}" && pwd)
CDP=${2:?cdp port}
INSPECT=${3:?inspect port}
USERDATA=${4:?user-data dir}
MODE=${5:-dev}
HERE=$(cd "$(dirname "$0")" && pwd)

case "$USERDATA" in
  *"Application Support/Uxie"*) echo "refusing to use the real Uxie profile" >&2; exit 1 ;;
esac
for port in "$CDP" "$INSPECT"; do
  if lsof -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then echo "port $port is already in use" >&2; exit 1; fi
done

ELECTRON_DIR=$(ls -d "$WORKTREE"/node_modules/.pnpm/electron@*/node_modules/electron | head -1)
[ -f "$ELECTRON_DIR/path.txt" ] || sh "$HERE/fix-electron.sh" "$WORKTREE"

mkdir -p "$USERDATA"
cd "$WORKTREE/apps/desktop"
pnpm exec electron-rebuild -f -w better-sqlite3 >/dev/null
if [ "$MODE" = prod ]; then
  pnpm exec electron-vite build >/dev/null
  exec pnpm exec electron-vite preview --skipBuild -- --remote-debugging-port="$CDP" --user-data-dir="$USERDATA" --inspect="$INSPECT"
fi
exec pnpm exec electron-vite dev --remoteDebuggingPort "$CDP" -- --user-data-dir="$USERDATA" --inspect="$INSPECT"
