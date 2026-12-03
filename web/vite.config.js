import { defineConfig } from 'vite';
// Relative base so the build works from any URL path, file:// inside the
// Android WebView, and inside artifact hosting.
export default defineConfig({
  base: './',
  server: { fs: { allow: ['..'] }, host: true },
  build: { outDir: 'dist', assetsDir: 'bundle', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500, target: 'es2020' },
});
