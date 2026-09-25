import { defineConfig } from 'vite';

export default defineConfig({
  root: 'apps/web',
  publicDir: 'public',
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  build: {
    outDir: '../../dist/web',
    emptyOutDir: true,
  },
  worker: {
    format: 'es',
  },
});
