#!/usr/bin/env bash
# Check that a packaged DMG holds an app macOS will open and that it starts:
#   bash scripts/verify-dmg.sh apps/desktop/dist/Uxie-0.2.0-arm64.dmg
set -euo pipefail

dmg="${1:?usage: verify-dmg.sh <dmg>}"
work="$(mktemp -d)"
pid=""
cleanup() {
  if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  hdiutil detach "$work/mount" -quiet 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

mkdir "$work/mount"
hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$work/mount" -quiet
app="$work/mount/Uxie.app"
codesign --verify --deep --strict "$app"

"$app/Contents/MacOS/Uxie" --user-data-dir="$work/profile" --remote-debugging-port=0 \
  >"$work/log" 2>&1 &
pid=$!

port_file="$work/profile/DevToolsActivePort"
for _ in $(seq 60); do
  kill -0 "$pid" 2>/dev/null || { cat "$work/log" >&2; echo "app exited during startup" >&2; exit 1; }
  if [ -s "$port_file" ] && [ -s "$work/profile/uxie.db" ] &&
    curl -sf "http://127.0.0.1:$(head -1 "$port_file")/json/list" | grep -q 'renderer/index.html'; then
    echo "signature valid, app started"
    exit 0
  fi
  sleep 1
done
cat "$work/log" >&2
echo "app did not open its window" >&2
exit 1
