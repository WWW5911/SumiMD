/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  // HybridWebView serves from a custom origin; relative paths keep assets resolvable.
  base: './',
  build: {
    // Built engine ships inside the MAUI app (MauiAsset: Resources/Raw/**).
    outDir: '../src/MdViewerr/Resources/Raw/webview',
    emptyOutDir: true,
    // Never inline assets as data: URIs — the CSP only allows 'self' (KaTeX's small fonts were
    // being inlined and then blocked). Local files cost nothing in a desktop app.
    assetsInlineLimit: 0,
  },
  // Vitest leaves CSS out by default, ?raw included: tokens.test.ts then read an empty string and passed vacuously.
  test: { css: true },
});
