import { defineConfig } from 'vite';

export default defineConfig({
  // HybridWebView serves from a custom origin; relative paths keep assets resolvable.
  base: './',
  build: {
    // Built engine ships inside the MAUI app (MauiAsset: Resources/Raw/**).
    outDir: '../src/MdViewerr/Resources/Raw/webview',
    emptyOutDir: true,
  },
});
