import { resolve } from "path";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";
import { THEME_BOOTSTRAP_SCRIPT } from "../../shared/lib/theme";

export default defineConfig({
  main: {
    // Only package.json "dependencies" stay external and ship as node_modules; anything in
    // devDependencies is bundled, which ESM-only packages and workspace TS source need.
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        "@uxie/shared": resolve(__dirname, "../../shared"),
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    resolve: {
      alias: {
        "@uxie/shared": resolve(__dirname, "../../shared"),
        "@": resolve(__dirname, "src/renderer"),
      },
    },
    plugins: [
      react(),
      {
        name: "uxie-theme-bootstrap",
        transformIndexHtml: () => [
          {
            tag: "script",
            children: THEME_BOOTSTRAP_SCRIPT,
            injectTo: "head-prepend",
          },
        ],
      },
    ],
    // scribe imports its native canvas binding only when `process` exists, which the
    // sandboxed renderer and its workers don't have, so it must not be bundled.
    optimizeDeps: { exclude: ["scribe.js-ocr"] },
    worker: {
      format: "es",
      rollupOptions: { external: ["@scribe.js/canvas"] },
    },
    css: {
      postcss: resolve(__dirname, "postcss.config.mjs"),
    },
    build: {
      // Electron ships a modern Chromium, so skip legacy transpilation/polyfills.
      target: "esnext",
      rollupOptions: { external: ["@scribe.js/canvas"] },
    },
  },
});
