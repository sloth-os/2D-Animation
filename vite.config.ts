import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
/** Puts the studio's own license beside the app, and names every package that was built into it, with its license and where its source is. */
function notices(): Plugin {
  const own = (s: string) => readFileSync(s, 'utf8'), allowed = /^(MIT|ISC|0BSD|BSD-[23]-Clause|Apache-2\.0|MPL-2\.0|Unlicense)$/;
  return {
    name: 'notices', apply: 'build',
    generateBundle(_o, bundle) {
      const found = new Set<string>(); for (const item of Object.values(bundle)) if (item.type === 'chunk') for (const id of Object.keys(item.modules)) { const m = /^.*node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(id.replace(/\\/g, '/').replace(/^\0/, '')); if (m) found.add(m[0]); }
      const parts = [...found].filter((d) => existsSync(`${d}/package.json`)).map((dir) => {
        const p = JSON.parse(own(`${dir}/package.json`)), from = String(p.repository?.url ?? p.repository ?? p.homepage ?? '').replace(/^git\+|\.git$/g, '').replace(/^git:/, 'https:'), author = String(p.author?.name ?? p.author ?? '').replace(/\s*[<(].*$/, '') || `the authors of ${p.name}`, text = readdirSync(dir).filter((f) => /^(licen[sc]e|notice|copying)/i.test(f) && !/\.(js|json)$/.test(f)).map((f) => own(`${dir}/${f}`).trim());
        if (!allowed.test(p.license)) this.error(`${p.name} comes under ${p.license ?? 'no license'}, which was not checked against the studio's own two licenses (LICENSING.md).`);
        const same = p.license === 'Apache-2.0' && text.length === 1 && text[0].length > 9000; return { name: p.name as string, text: `=== ${p.name} ${p.version} (${p.license}) ===\n${from && `Source: ${from}\n`}\n${same || (p.license === 'Apache-2.0' && !text.length) ? `Copyright ${author}. The text of the Apache License, Version 2.0, stands further down in this file.` : text.length ? text.join('\n\n') : p.license === 'MIT' ? `Copyright (c) ${author}\n\n${MIT}` : `Copyright ${author}.`}\n` };
      }).sort((a, b) => a.name.localeCompare(b.name));
      const head = own('src/third-party.txt'), at = head.indexOf('=== MathJax'); this.emitFile({ type: 'asset', fileName: 'third-party.txt', source: `${head.slice(0, at)}${parts.map((p) => p.text).join('\n')}\n${head.slice(at)}` });
      this.emitFile({ type: 'asset', fileName: 'license.txt', source: `2D Animation Studio\nCopyright (C) 2026 sloth-os\n\n${own('LICENSING.md').trim()}\n\n${'='.repeat(78)}\n\n${own('LICENSE')}` });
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
  plugins: [notices(), offline(), companion()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1400 },
  server: { port: 5178 },
});
