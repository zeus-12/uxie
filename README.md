<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
  <img alt="Highlighted lines of a page beside the Uxie brain" src="docs/assets/banner-light.svg" width="100%">
</picture>

<h1 align="center">Uxie</h1>

<p align="center"><strong>Read, annotate and talk to your PDFs.</strong></p>

<p align="center">
  <a href="https://github.com/zeus-12/uxie/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/zeus-12/uxie?color=004aad&label=release"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-004aad"></a>
  <img alt="macOS on Apple Silicon" src="https://img.shields.io/badge/macOS-Apple%20Silicon-004aad">
</p>

<p align="center">
  <a href="https://uxie.vercel.app">Web app</a> ·
  <a href="https://www.youtube.com/watch?v=m97zcPWSceU">Demo video</a> ·
  <a href="https://vishnuu.com/blog/why-i-built-uxie">Blog</a> ·
  <a href="https://uxie.vercel.app/feedback">Feedback</a> ·
  <a href="https://github.com/zeus-12/uxie/releases">Releases</a>
</p>

Uxie is a PDF reader for studying. Highlight a passage and it links back into your notes, ask the
document questions, turn it into flashcards, or have it read aloud sentence by sentence.

It started as a hackathon project, which won 🥇, and now ships as two apps from one codebase: a hosted
web app, and a Mac app that keeps your documents on your machine.

## Install

Use it in the browser at [uxie.vercel.app](https://uxie.vercel.app), or install the Mac app (Apple Silicon):

```bash
brew trust --tap zeus-12/uxie
brew install --cask zeus-12/uxie/uxie
```

The Mac app needs no account. Its AI features use any OpenAI-compatible endpoint you set in Settings,
including a local one. See [Install](docs/install.md) for updates and the DMG.

## What it does

- **Annotate**: highlights link into your notes and jump back to the page on click
- **Take notes**: custom blocks, AI autocompletion and text enhancement, export as markdown
- **Ask**: summarise a PDF or ask it questions
- **Flashcards**: made from the document, with AI evaluation of your answers
- **Listen**: text-to-speech that highlights each sentence, with local models or the browser's
- **Reading modes**: bionic, RSVP, read-along, full-screen, and links turned off
- **OCR**: English only, on the web app

## Learn more

- [Architecture](docs/architecture.md): how the web and desktop apps differ, and the repo layout
- [Development](docs/development.md): running it locally, scripts, releasing and contributing
- [Why I built Uxie](https://vishnuu.com/blog/why-i-built-uxie): the blog post
- [Web app](apps/web/README.md), [desktop app](apps/desktop/README.md) and [shared code](shared/README.md)

## License

[MIT](LICENSE). The PDFs used as [test fixtures](shared/__tests__/fixtures/reflow/README.md) keep their own licences.
