---
name: verify
description: Drive a real Uxie instance end to end — the Electron desktop app over CDP (throwaway profile) and the web /demo in headless Chromium — with screenshots and captioned video. Use to verify any UI/reader change before calling it done, or when asked to "verify", "test end to end", "record the flow".
---

# Verify Uxie end to end

Everything here drives the real app. Never stub app logic; the only stub allowed is the native file picker (macOS dialogs can't be driven over CDP).

Run commands from the repo root, not from this folder: this folder has its own `node_modules` and a shell started inside it can pick up a different Node.

## One-time setup

```sh
npm install --prefix .claude/skills/verify   # playwright + tsx for the drivers
```

## Desktop (Electron)

```sh
sh .claude/skills/verify/launch-desktop.sh <worktree> <cdp-port> <inspect-port> <user-data-dir> [dev|prod]
```

- Run it in the background; it stays up. Wait until `curl -s localhost:<cdp-port>/json/list` lists a `"page"` and the log prints `[uxie] SQLite DB: <user-data-dir>/uxie.db`. Check that path before doing anything else.
- `<user-data-dir>` must be a scratch directory. The script refuses the real `~/Library/Application Support/Uxie`.
- Ports must be free; the script refuses taken ones. Sessions running in parallel each take their own pair (e.g. 9333/9334, 9433/9439). If you connect to a port you didn't launch, you are driving someone else's app.
- `prod` builds the renderer and runs `electron-vite preview`, i.e. the sandboxed `file://` build that ships. Use it for anything that touches bundling (workers, wasm, native deps).
- It rebuilds `better-sqlite3` for Electron. Desktop vitest needs it rebuilt for Node again: `pnpm --filter @uxie/desktop test` does that in its `pretest`.
- `fix-electron.sh <worktree>` re-extracts Electron when `pnpm install` left it half-unzipped (happens under Node 26). The launch script calls it when needed.

File picker: `node .claude/skills/verify/stub-picker.mjs <inspect-port> <absolute.pdf>` makes the next "Add PDF" pick that file.

## Web /demo

```sh
sh .claude/skills/verify/launch-web-demo.sh <worktree> <port>
```

`/demo` is fully client-side, so the env schema is skipped and the Liveblocks key is a dummy. Anything behind sign-in (`/f/[docId]`, uploads) can't be verified this way: say so instead of claiming it.

## Driving and recording

- `connect.ts`: `desktopPage(cdpPort)` attaches to the running renderer; `webPage(url)` launches headless Chromium.
- `record.ts`: `installOverlays` (cursor, click ripple, key pills), `caption(page, step, html)`, `glideClick`, `typeSlowly`, `hold`, and `record(page, name)`, which returns a stop function that writes `$DEMO_OUT/<name>.mp4` (needs `ffmpeg`).
- Put screenshots and video in the worktree's `.verify-artifacts/` (git-excluded) or a scratch dir. Never commit them.
- Assert on real state (text layer contents, DB rows, file on disk), not only on what a screenshot looks like.

## Cases

Each case is a script in `cases/`. Run it with `OUT=<dir> DEMO_OUT=<dir> .claude/skills/verify/node_modules/.bin/tsx .claude/skills/verify/cases/<case>.ts ...`. Add a case when a flow is worth re-checking.

- `desktop-import-ocr.ts <cdp> <inspect> <scanned.pdf>`: Add PDF → review dialog → OCR → import; fails unless page 1 gets a real text layer.
- `desktop-import-cancel.ts <cdp> <inspect> <scanned.pdf>`: cancelling an import mid-OCR leaves nothing behind and the next import works.
- `desktop-import-interrupted.ts <cdp> <inspect> <a.pdf> <b.pdf>`: closing the dialog mid-pick or mid-drop, and PDFs that can't be read, never block later imports.
- `desktop-packaged-native.ts <Uxie.app> <cdp> <inspect> <a.pdf> <b.pdf>`: launches a packaged build itself, then checks PDFs opened from Finder, the app menu, updates and window state.
- `desktop-memory.ts <cdp> <inspect> <book title>`: per-process memory while opening, scrolling and closing a long PDF. Run it on `prod` before and after touching the reader. `nodes` and `canvases` must not grow with scrolling, and `closed` must have no canvases.
- `desktop-appearance.ts <cdp> <inspect>`: every mode and theme, themes stored by older versions, the translucent window and the saved base URL. The window blur itself never shows in CDP screenshots, so look at the real window for that.

## Known noise

- `apps/web` `sidebar.test.ts` fails on `main` under Node 26 (`localStorage.setItem` undefined). Not caused by your change.
- `next dev` mounts the PDF highlighter twice (React strict mode), so pages render twice in dev only.
- Muting the window (`setAudioMuted`) makes system-voice speech end instantly, so read-aloud looks broken. Set the utterance volume to 0 instead.
- `desktop-packaged-native.ts` needs PDFs with real text on page 1; an image-only cover times out.
