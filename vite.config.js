import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
// Vite snapshots public/ at startup and we ignore the big data folders in its watcher, so serve them straight from disk in dev.
const livePublic = {
  name: 'live-public',
  configureServer(s) {
    const root = path.resolve(s.config.publicDir), type = { json: 'application/json', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp3: 'audio/mpeg', wav: 'audio/wav', woff2: 'font/woff2' };
    // hmr is off, so re-expand the module/landmark globs on every page load: new files show up without a restart.
    const globs = ['src/core/engine.js', 'src/core/landmarks.js', 'src/modules/player/index.js'].map(f => path.resolve(s.config.root, f).replaceAll('\\', '/'));
    s.middlewares.use((q, r, next) => {
      const p0 = (q.url || '').split('?')[0]; if (p0 === '/' || p0 === '/index.html') for (const f of globs) for (const m of s.moduleGraph.getModulesByFile(f) || []) s.moduleGraph.invalidateModule(m);
      let u; try { u = decodeURIComponent((q.url || '').split('?')[0]); } catch { return next(); }
      if (!/^\/(data|textures|models|audio|fonts)\//.test(u)) return next();
      const f = path.join(root, path.normalize(u)); if (!f.startsWith(root + path.sep)) return next();
      fs.stat(f, (e, st) => {
        if (e || !st.isFile()) { r.statusCode = 404; return r.end(); }
        r.setHeader('Content-Type', type[f.split('.').pop().toLowerCase()] || 'application/octet-stream'); r.setHeader('Content-Length', st.size); r.setHeader('Cache-Control', 'no-cache');
        fs.createReadStream(f).on('error', () => r.destroy()).pipe(r);
      });
    });
  },
};
export default defineConfig({
  base: './',
  plugins: [livePublic],
  server: { port: 5173, strictPort: true, hmr: false, host: '127.0.0.1', watch: { ignored: ['**/public/data/**', '**/public/textures/**', '**/public/models/**', '**/public/audio/**', '**/pipeline/**', '**/docs/**', '**/.shots/**'] } },
  optimizeDeps: { noDiscovery: true, include: ['three', 'earcut'] },
  // Stable file names, one chunk for the landmarks of the detailed area (only fetched there), one each for the libraries and the core: a republish then only replaces files, and stays far below the host's file limit.
  worker: { format: 'es', rolldownOptions: { output: { entryFileNames: (c) => `assets/w-${path.basename(path.dirname(c.facadeModuleId || ''))}-[name].js`, chunkFileNames: 'assets/w-[name].js', assetFileNames: 'assets/[name][extname]' } } },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0, rolldownOptions: { output: { entryFileNames: 'assets/[name].js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]', codeSplitting: { groups: [{ name: 'three', test: /\/node_modules\//, priority: 3 }, { name: 'core', test: /\/src\/(core|materials|modules\/buildings\/(poly|consts))[/.]/, priority: 2 }, { name: 'landmarks-all', test: /\/src\/landmarks\//, priority: 1 }] } } } },
});
