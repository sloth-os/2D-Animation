/**
 * The whole studio, end to end, with real providers: Chrome has the studio open, an MCP client works on the film in it,
 * the person's "Go ahead" is pressed for each thing that costs money, mm-gateway makes the material, and the film is
 * exported to MP4. It spends money: one generation of each kind that mm-gateway can make.
 *
 * Run: STUDIO_URL=http://localhost:5178 node scripts/e2e.ts --yes
 * E2E_KINDS picks the kinds (image audio music video). The *_IMAGE_MODEL, *_AUDIO_MODEL... names of mm-gateway's own
 * environment pick the models; without them the gateway chooses. The film, the video and pictures go to out/e2e.
 */
import { appendFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { chromium } from 'playwright-core';

if (!process.argv.includes('--yes')) { console.log('This makes real pictures, speech, music and video through mm-gateway, which costs money. Add --yes to go ahead.'); process.exit(1); }
const studio = process.env.STUDIO_URL ?? 'http://localhost:5178', out = process.env.E2E_OUT ?? 'out/e2e', MINUTE = 60_000;
type Kind = 'image' | 'audio' | 'music' | 'video';
const kinds = (process.env.E2E_KINDS || 'image audio music video').split(/[\s,]+/) as Kind[];
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' }), page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), complaints: string[] = [];
page.on('pageerror', (e) => complaints.push(e.message));
await page.goto(studio);
await page.getByRole('button', { name: /^Empty film/ }).click();

const client = new Client({ name: 'studio-e2e', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', studio)));
/** Call a tool as an MCP client would. For one that spends, press the button in the page that the person would press. */
async function call(name: string, args: Record<string, unknown> = {}, spends = false): Promise<any> {
  const asked = spends ? page.getByRole('alertdialog').getByRole('button', { name: 'Go ahead' }).click({ timeout: MINUTE }) : null;
  asked?.catch(() => {});
  const r = await client.callTool({ name, arguments: args }, { timeout: 5 * MINUTE }) as { content: { type: string; text?: string }[]; isError?: boolean };
  const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  if (r.isError) throw new Error(text);
  await asked;
  try { return JSON.parse(text); } catch { return text; }
}
// The tab connects to the server, and through it to mm-gateway, a moment after it opens.
let listed: unknown;
for (let i = 0; ; i++) { try { listed = await call('list_models'); break; } catch (error) { if (i > 30) throw error; await page.waitForTimeout(1000); } }
const models: { id: string; modality: string }[] = Array.isArray(listed) ? listed : [];
const wanted = (kind: Kind) => {
  const name = kind === 'audio' ? /_(AUDIO|TTS)_MODEL$/ : new RegExp(`_${kind.toUpperCase()}_MODEL$`), served = new Set(models.filter((m) => m.modality === kind).map((m) => m.id));
  const chosen = Object.entries(process.env).filter(([k, v]) => name.test(k) && v && served.has(v)).map(([, v]) => v!);
  return chosen.length ? [...new Set(chosen)] : served.size ? [undefined] : [];
};
const report: { kind: Kind; model?: string; seconds?: number; cost?: number; made?: unknown; problems: string[] }[] = [];
/** Try the models set up for this kind until one makes it, three at most. */
async function make(kind: Kind, tool: string, args: Record<string, unknown>) {
  if (!kinds.includes(kind)) return null;
  const line = { kind, problems: [] as string[] } as (typeof report)[number], from = Date.now(), choices = wanted(kind).slice(0, 3);
  report.push(line);
  if (!choices.length) { console.log(`- ${kind}: no model for this is set up in mm-gateway`); return null; }
  for (const model of choices) {
    try {
      let r = await call(tool, { ...args, ...(model && { model }), wait_seconds: 200 }, true);
      for (const until = Date.now() + 12 * MINUTE; r.state !== 'done' && Date.now() < until;) r = await call('get_generation', { generation: r.generation, wait_seconds: 200 });
      if (r.state !== 'done') throw new Error('It took too long.');
      Object.assign(line, { model: r.model, seconds: Math.round((Date.now() - from) / 1000), cost: r.cost_usd, made: r.made });
      console.log(`✓ ${kind}: ${r.model}, ${line.seconds}s, ${JSON.stringify(r.made)}`); return r.made[0].asset as string;
    } catch (error) { const why = `${model ?? 'any model'}: ${(error as Error).message}`; line.problems.push(why); console.log(`✗ ${kind}: ${why}`); }
  }
  return null;
}

await call('update_film', { name: 'Harbour light', style: 'soft gouache, warm evening light, no text' });
await call('update_scene', { scene: 1, name: 'The harbour', seconds: 6 });
await call('add_character', { name: 'Miso', species: 'cat' });
const picture = await make('image', 'generate_image', { prompt: 'A small fishing harbour at dusk, boats at rest, wide empty quay in front', scene: 1 });
await call('place_character', { scene: 1, character: 'Miso' });
const line = await call('add_dialogue', { scene: 1, character: 'Miso', text: 'The tide is late tonight, but the lamp is lit.', at: 0.5 });
await make('audio', 'generate_speech', { line: line.sound });
await make('music', 'generate_music', { prompt: 'Calm evening by the sea, solo piano, slow', seconds: 30 });
if (kinds.includes('video') && wanted('video').length) {
  const scene = await call('add_scene', { name: 'The water', seconds: 4 });
  await make('video', 'generate_video', { prompt: 'Slow waves rolling into a small harbour at dusk', scene: scene.id, seconds: 5 });
}
const film = await call('get_film'), check = await call('check_film');
console.log('Check:', JSON.stringify(check));
await page.screenshot({ path: join(out, 'studio.png') });

// Export as a person would.
await page.getByRole('banner').getByRole('button', { name: 'Export' }).click();
const dialog = page.getByRole('dialog', { name: 'Export' });
async function save(kind: string, name: string) {
  await dialog.getByText(kind, { exact: true }).click();
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 6 * MINUTE }), dialog.getByRole('button', { name: 'Export' }).click()]);
  await file.saveAs(join(out, name)); console.log(`Saved ${name}, ${(statSync(join(out, name)).size / 1048576).toFixed(1)} MB`);
}
await save('MP4 video', 'harbour-light.mp4'); await page.screenshot({ path: join(out, 'export.png') });
await save('Film file', 'harbour-light.2dfilm');
await client.close(); await browser.close();

const missing = report.filter((r) => !r.model && r.problems.length), made = report.filter((r) => r.model);
const summary = ['## Real end-to-end test', '', '| Kind | Model | Seconds | Cost (USD) | Problems |', '|---|---|---|---|---|', ...report.map((r) => `| ${r.kind} | ${r.model ?? (r.problems.length ? 'failed' : 'not set up')} | ${r.seconds ?? ''} | ${r.cost ?? ''} | ${r.problems.join('<br>').replace(/[|\n]/g, ' ')} |`), '', `Film: ${film.scenes?.length ?? '?'} scenes. The video, the film and pictures of the studio are in this run's artifacts.`].join('\n');
writeFileSync(join(out, 'report.md'), summary); console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
if (complaints.length) console.log('Errors in the page:', complaints);
if (!made.length || missing.length || complaints.length || (kinds.includes('image') && !picture && wanted('image').length)) process.exit(1);
