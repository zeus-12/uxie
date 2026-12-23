# Architecture

## The two apps

|                | **Web** (`apps/web`)                   | **Desktop** (`apps/desktop`)                     |
| -------------- | -------------------------------------- | ------------------------------------------------ |
| Runtime        | Next.js on Vercel                      | Electron (macOS arm64)                            |
| Data           | Supabase Postgres via Prisma           | SQLite on disk via Drizzle                        |
| Files          | Uploadthing                            | Local `userData` folder, served over `uxie-pdf://` |
| Vectors        | Pinecone (768-dim)                     | sqlite-vec (768-dim)                              |
| Embeddings     | `bge-base-en-v1.5` via Hugging Face API | the same model, run on-device via transformers.js |
| LLM            | Google Gemini                          | Any OpenAI-compatible endpoint you point it at    |
| Auth           | NextAuth (Google)                      | None — single local user                          |
| Collaboration  | Liveblocks                             | —                                                 |
| Accounts/plans | Free / Free Plus / Pro limits          | No limits                                         |

Both render the same reader, notes editor, flashcards and chat UI out of `shared/`.

> Both apps embed with the same model at the same dimension
> (`shared/lib/embedding-models.ts`); desktop just runs it locally rather than calling
> an API. The stores still hold slightly different vectors — desktop uses the quantized
> `q8` build — so they aren't byte-for-byte interchangeable, but the dimensions match.

## Repo layout

```
apps/
  web/        Next.js app          → apps/web/README.md
  desktop/    Electron app         → apps/desktop/README.md
shared/       UI + logic used by both → shared/README.md
scripts/      release.sh, generate-icons.sh
patches/      pnpm patch for react-pdf-highlighter
```

pnpm workspace, packages named `@uxie/web`, `@uxie/desktop`, `@uxie/shared`.
