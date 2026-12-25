import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Writes sw.js with the list of files that make the app work offline. The pose model and its WebAssembly are kept once they are first used. */
function offline(): Plugin {
  return {
    name: 'offline', apply: 'build', enforce: 'post',
    generateBundle(_o, bundle) {
      const skip = /\.(map|wasm)$/, files = ['./index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable.png'], hash = createHash('sha256');
      for (const [name, item] of Object.entries(bundle)) { if (skip.test(name) || name === 'index.html') { if (name === 'index.html') hash.update(String((item as { source?: unknown }).source)); continue; } files.push(`./${name}`); hash.update(name); }
      for (const f of files.slice(1, 6)) hash.update(readFileSync(`public/${f}`));
      const sw = readFileSync('src/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify([...new Set(files)]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}
/** In development, the companion server's addresses work on Vite's port too. */
function companion(): Plugin {
  return {
    name: 'companion', apply: 'serve',
    async configureServer(server) {
      const { createApp } = await import('./server/app.ts'), { readConfig } = await import('./server/config.ts'), app = createApp({ config: readConfig() });
      server.middlewares.use((req, res, next) => { app.handler(req, res).then((done) => { if (!done) next(); }, next); });
    },
  };
}
export default defineConfig({
  base: './',
  plugins: [offline(), companion()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1400 },
  server: { port: 5178 },
});
