import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  esbuild: { jsx: 'automatic' },
  server: { host: '0.0.0.0', port: 8080, strictPort: true, allowedHosts: true },
  build: { outDir: 'dist', assetsDir: 'bundle' },
});
