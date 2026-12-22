import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  root: 'apps/web',
  publicDir: 'public',
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  build: {
    outDir: '../../dist/web',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/playcanvas')) {
            return 'playcanvas';
          }
          return undefined;
        },
      },
    },
  },
  worker: {
    format: 'es',
  },
});
