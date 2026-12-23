# Install the desktop app

Apple Silicon Macs only.

```bash
brew trust --tap zeus-12/uxie
brew install --cask zeus-12/uxie/uxie
```

Later updates: `brew upgrade --cask zeus-12/uxie/uxie`.

The DMGs on the [releases page](https://github.com/zeus-12/uxie/releases) work too, but the app
isn't notarized by Apple, so macOS blocks it until you clear the quarantine flag:

```bash
xattr -dr com.apple.quarantine /Applications/Uxie.app
```
