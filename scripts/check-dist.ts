/** Checks the build: everything the offline worker promises exists, and nothing points outside the app's own folder. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const dist = new URL('../dist/', import.meta.url), text = (f: string) => readFileSync(new URL(f, dist), 'utf8'), problems: string[] = [];
for (const [f, what] of [['license.txt', 'GNU AFFERO GENERAL PUBLIC LICENSE'], ['license.txt', 'What you make is yours'], ['third-party.txt', '=== mediabunny'], ['third-party.txt', 'Apache License']]) if (!existsSync(new URL(f, dist)) || !text(f).includes(what)) problems.push(`${f} lacks “${what}”`);
const files: string[] = JSON.parse(/FILES = (\[.*?\]);/s.exec(text('sw.js'))![1]);
for (const f of files) if (!existsSync(new URL(f, dist))) problems.push(`sw.js lists ${f}, which was not built`);
for (const f of readdirSync(new URL('assets/', dist))) if (!/\.(map|wasm)$/.test(f) && !files.includes(`./assets/${f}`)) problems.push(`assets/${f} is missing from sw.js`);
// The pose model comes when it is first used, and then stays.
for (const f of ['models/face.json', 'models/face.bin', 'models/movenet-thunder.json', 'models/movenet-thunder.bin', 'models/blazepose-full.json', 'models/blazepose-full.bin']) if (!existsSync(new URL(f, dist))) problems.push(`${f} is missing`);
for (const m of text('index.html').matchAll(/(?:src|href)="([^"]+)"/g)) if (!m[1].startsWith('./')) problems.push(`index.html loads ${m[1]}`);
if (/__(FILES|VERSION)__/.test(text('sw.js'))) problems.push('sw.js was not filled in');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`Build is complete: ${files.length} files work offline.`);
