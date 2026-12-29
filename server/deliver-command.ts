import { existsSync } from 'node:fs';
import { destination } from '../src/deliver/destinations.ts';

/** `deliver FILE DIR --to WHO`: ends with 2 when something does not measure as it is asked for, so a script can stop. */
export async function deliverCommand(args: string[]): Promise<number> {
  const value = (name: string) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; }, to = value('--to'), height = value('--height'), without = value('--without')?.split(',').map((s) => s.trim()), more = value('--with')?.split(',').map((s) => s.trim()), [file, dir] = args;
  if (!file || !dir || !to || args.length > 2) throw new Error('Usage: deliver FILE.2dfilm DIR --to WHO [--height N] [--without stems,textless,captions,cut,papers] [--with psd,layers]');
  if (!existsSync(file)) throw new Error(`There is no file ${file}.`); if (height && !(Number(height) >= 90 && Number(height) <= 4320)) throw new Error('--height is a number from 90 to 4320.');
  const order = { to: destination(to), height: height ? Number(height) : undefined, without, with: more }, { Headless } = await import('./headless.ts'), h = await Headless.open(file); let last = '';
  try {
    const r = await h.deliver(dir, order, { progress: (what, done, total) => { const text = `${what} ${Math.round((done / Math.max(1, total)) * 100)}%`; if (process.stderr.isTTY && text !== last) process.stderr.write(`\r${(last = text).padEnd(60)}`); } });
    if (last) process.stderr.write('\r'.padEnd(62) + '\r'); const bad = r.checks.filter((c) => c.ok === false);
    console.log(`${r.name}, for ${r.to}: ${r.files.length} entries in ${dir}\n${r.checks.map((c) => `  ${c.ok === false ? 'LOOK' : c.ok ? 'good' : '    '}  ${c.what}: ${c.text}`).join('\n')}`);
    return bad.length ? 2 : 0;
  } finally { h.close(); }
}
