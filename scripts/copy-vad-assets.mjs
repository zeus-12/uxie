// Copies the on-device Speak Along (VAD) runtime assets into public/vad/ so
// they are served locally instead of being fetched from a CDN or (incorrectly)
// resolved relative to a webpack chunk. Version-matched by copying straight
// from node_modules, so it stays correct across dependency upgrades.
//
// Runs automatically via predev/prebuild. public/vad/ is gitignored.
import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);

const vadDist = dirname(require.resolve("@ricky0123/vad-web"));
// vad-web pulls in its own onnxruntime-web; copy the exact matching wasm build.
const ortDist = dirname(
  require.resolve("onnxruntime-web", {
    paths: [require.resolve("@ricky0123/vad-web")],
  }),
);

const outDir = join(process.cwd(), "public", "vad");
mkdirSync(outDir, { recursive: true });

// Silero VAD model + worklet, and the CPU wasm ORT backend it loads
// (onnxruntime-web/wasm → ort-wasm-simd-threaded.*). No webgpu/jsep build is
// needed since the VAD runs on the wasm backend.
const files = [
  [vadDist, "vad.worklet.bundle.min.js"],
  [vadDist, "silero_vad_v5.onnx"],
  [ortDist, "ort-wasm-simd-threaded.mjs"],
  [ortDist, "ort-wasm-simd-threaded.wasm"],
];

for (const [srcDir, name] of files) {
  cpSync(join(srcDir, name), join(outDir, name));
}

console.log(`✓ Copied ${files.length} VAD assets to public/vad/`);
