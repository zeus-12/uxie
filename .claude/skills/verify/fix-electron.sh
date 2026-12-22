#!/bin/sh
# Usage: fix-electron.sh <worktree>
# Electron's postinstall unzip leaves dist/ half-extracted under Node 26. Re-extract the
# cached zip it already downloaded, after checking it against Electron's own checksums.
set -eu

WORKTREE=$(cd "${1:?usage: fix-electron.sh <worktree>}" && pwd)
ELECTRON_DIR=$(ls -d "$WORKTREE"/node_modules/.pnpm/electron@*/node_modules/electron | head -1)
VERSION=$(node -p "require('$ELECTRON_DIR/package.json').version")
ARCH=$(uname -m | sed 's/x86_64/x64/')
ZIP_NAME="electron-v$VERSION-darwin-$ARCH.zip"
ZIP=$(find "$HOME/Library/Caches/electron" -name "$ZIP_NAME" | head -1)
[ -n "$ZIP" ] || { echo "no cached $ZIP_NAME; run: node $ELECTRON_DIR/install.js" >&2; exit 1; }

EXPECTED=$(node -p "require('$ELECTRON_DIR/checksums.json')['$ZIP_NAME']")
ACTUAL=$(shasum -a 256 "$ZIP" | cut -d' ' -f1)
[ "$EXPECTED" = "$ACTUAL" ] || { echo "checksum mismatch for $ZIP" >&2; exit 1; }

rm -rf "$ELECTRON_DIR/dist"
mkdir "$ELECTRON_DIR/dist"
ditto -x -k "$ZIP" "$ELECTRON_DIR/dist"
printf "Electron.app/Contents/MacOS/Electron" > "$ELECTRON_DIR/path.txt"
ELECTRON_RUN_AS_NODE=1 "$ELECTRON_DIR/dist/Electron.app/Contents/MacOS/Electron" -e "console.log('electron', process.versions.electron)"
