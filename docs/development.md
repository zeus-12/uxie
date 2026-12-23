# Development

**Prerequisites:** [Node.js](https://nodejs.org/en/) 20+, [pnpm](https://pnpm.io/installation) 9.

```bash
git clone https://github.com/zeus-12/uxie.git
cd uxie
pnpm install
```

Then follow whichever app you want to run:

- **Web** — needs Supabase, Uploadthing, Pinecone, Google OAuth + Gemini keys.
  See [`apps/web/README.md`](../apps/web/README.md).
- **Desktop** — needs no accounts or keys to start; you point it at an LLM endpoint
  in Settings on first run. See [`apps/desktop/README.md`](../apps/desktop/README.md).

## Root scripts

| Command               | What it does                                     |
| --------------------- | ------------------------------------------------ |
| `pnpm dev:web`        | Next dev server on :3000                          |
| `pnpm dev:desktop`    | electron-vite dev (rebuilds native modules first) |
| `pnpm build:web`      | Production Next build                             |
| `pnpm build:desktop`  | Bundle main/preload/renderer into `apps/desktop/out` |
| `pnpm typecheck`      | Typecheck both apps                               |
| `pnpm lint`           | ESLint (web)                                      |
| `pnpm format`         | Prettier across the repo                          |
| `pnpm release <ver>`  | Tag and push a desktop release (see [Releasing](#releasing-the-desktop-app))        |

## Releasing the desktop app

```bash
pnpm release 0.2.0
```

One command, from a clean `main`: it bumps the version, tags and pushes. CI then typechecks, tests,
builds the DMG, checks that the app in it starts, and publishes a GitHub Release. The command waits
for that and updates the Homebrew cask in [homebrew-uxie](https://github.com/zeus-12/homebrew-uxie).

## Contributing

Issues and PRs welcome — [github.com/zeus-12/uxie](https://github.com/zeus-12/uxie/issues).
Fork, branch, commit, open a PR against `main`.

Please run `pnpm typecheck` and `pnpm format` before opening a PR.
