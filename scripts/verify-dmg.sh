#!/usr/bin/env bash
set -euo pipefail

dmg="${1:?usage: verify-dmg.sh <dmg>}"
work="$(mktemp -d)"
app="$work/mount/Uxie.app"
pid=""
cleanup() {
  local status=$?
  if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  # Electron's helper processes can hold the volume for a moment after the app exits.
  for _ in $(seq 10); do
    [ -d "$app" ] || break
    hdiutil detach "$work/mount" -quiet 2>/dev/null || sleep 1
  done
  if [ -d "$app" ]; then hdiutil detach "$work/mount" -force -quiet || true; fi
  rm -rf "$work" || true
  exit "$status"
}
trap cleanup EXIT

mkdir "$work/mount"
hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$work/mount" -quiet
codesign --verify --deep --strict "$app"

"$app/Contents/MacOS/Uxie" --user-data-dir="$work/profile" --remote-debugging-port=0 \
  >"$work/log" 2>&1 &
pid=$!

port_file="$work/profile/DevToolsActivePort"
for _ in $(seq 60); do
  kill -0 "$pid" 2>/dev/null || { cat "$work/log" >&2; echo "app exited during startup" >&2; exit 1; }
  if [ -s "$port_file" ] && [ -s "$work/profile/uxie.db" ] &&
    node "$(dirname "$0")/renderer-text.mjs" "$(head -1 "$port_file")" 2>>"$work/log" | grep -q 'No files yet'; then
    echo "signature valid, app loaded an empty library"
    exit 0
  fi
  sleep 1
done
cat "$work/log" >&2
echo "app did not load its library" >&2
exit 1
