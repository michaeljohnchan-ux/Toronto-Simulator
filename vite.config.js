import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true, hmr: false, host: '127.0.0.1', watch: { ignored: ['**/public/data/**', '**/pipeline/**', '**/docs/**', '**/.shots/**'] } },
  optimizeDeps: { noDiscovery: true, include: ['three', 'postprocessing', 'n8ao', 'three-mesh-bvh', 'earcut'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
});
