/** Builds one sample for each kind of motion graphics video, with the same tools the agents and MCP clients use. Run: npm run samples */
import { writeFileSync } from 'node:fs';
import { newProject } from '../src/engine/defaults.ts';
import { checkFilm } from '../src/engine/check.ts';
import { Store } from '../src/state/store.ts';
import type { Project } from '../src/engine/types.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

type Do = (name: string, args?: Record<string, unknown>) => Promise<any>;
async function make(file: string, base: Partial<Project>, theme: Record<string, unknown>, build: (t: Do) => Promise<void>) {
  const store = new Store(newProject({ ...base, id: `prj_sample_${file}` })), t: Do = async (name, args = {}) => { const r = await runTool(allTools, name, args, { store } as never); if (r.isError) throw new Error(`${file}: ${name}: ${r.text}`); return JSON.parse(r.text); };
  await t('set_theme', theme); await build(t);
  const problems = checkFilm(store.project).filter((i) => i.level === 'problem'); if (problems.length) throw new Error(`${file}: ${problems.map((i) => `${i.scene} ${i.text}`).join('; ')}`);
  for (const i of checkFilm(store.project)) console.log(`  ${i.scene ?? ''} ${i.text}`);
  writeFileSync(`examples/${file}.json`, JSON.stringify(store.project)); console.log(file, store.project.scenes.length, 'scenes', JSON.stringify(store.project).length, 'bytes');
}

await make('motion', { name: 'Everything moves', width: 1280, height: 720, fps: 30 }, { theme: 'grape' }, async (t) => {
  await t('add_template', { template: 'quote', title: 'Everything *moves.*', background: 'dots', name: 'Everything moves' });
  await t('add_template', { template: 'cards', title: 'Four ways to arrive', items: ['Slide (arrow-up)', 'Pop (sparkles)', 'Draw (pen-tool)', 'Fade (cloud)'], transition: 'push', transition_seconds: 0.5 });
  for (const [n, enter, name] of [['Card', 'left', 'Name'], ['Card 2', 'pop', 'Name 2'], ['Card 3', 'draw', 'Name 3'], ['Card 4', 'fade', 'Name 4']]) await t('set_motion', { scene: 2, layers: [n, name], enter, enter_seconds: 0.9 });
  // One shape becomes the next: the same names in both scenes make it travel.
  await t('add_scene', { name: 'A dot', seconds: 2.4, background: '@bg', transition: 'zoom', transition_seconds: 0.6, note: 'A dot waits.' });
  await t('add_shape', { scene: 'A dot', shape: 'rect', name: 'Shape', x: 640, y: 330, width: 90, height: 90, corner_radius: 45, fill: '@accent', enter: 'pop' });
  await t('add_text', { scene: 'A dot', text: 'A dot', name: 'Title', x: 640, y: 480, size: 44, start: 0.3, enter: 'up' });
  await t('add_scene', { name: 'A card', seconds: 2.4, background: '@surface', transition: 'morph', transition_seconds: 0.9, note: 'The dot opens into a card.' });
  await t('add_shape', { scene: 'A card', shape: 'rect', name: 'Shape', x: 640, y: 360, width: 620, height: 330, corner_radius: 34, fill: '@accent' });
  await t('add_text', { scene: 'A card', text: 'becomes a card', name: 'Title', x: 640, y: 360, size: 72, color: '@bg', weight: 800 });
  await t('add_scene', { name: 'A stage', seconds: 2.8, background: '@accent', transition: 'morph', transition_seconds: 0.9, note: 'The card becomes the whole picture.' });
  await t('add_shape', { scene: 'A stage', shape: 'rect', name: 'Shape', x: 640, y: 360, width: 1300, height: 740, fill: '@bg' });
  await t('add_prop', { scene: 'A stage', kind: 'ribbons', width: 1300, height: 740, start: 0.9, enter: 'fade', name: 'Ribbons' });
  await t('add_text', { scene: 'A stage', text: 'and then a *stage.*', name: 'Title', x: 640, y: 330, size: 104, weight: 850 });
  await t('add_template', { template: 'stat', number: '30', title: 'pictures a second, all drawn by code', icon: 'film', transition: 'zoom' });
  await t('add_template', { template: 'logo', title: 'Motion', subtitle: 'Shapes, words and timing', icon: 'sparkles' });
  await t('add_sound', { music: 'upbeat', volume: 0.45, fade_out: 1.5 });
});

await make('data', { name: 'A fuller planet', width: 1280, height: 720, fps: 30, captions: true }, { theme: 'midnight' }, async (t) => {
  const source = 'Source: World Bank, World Development Indicators, through FRED';
  await t('add_template', { template: 'title', title: 'A *fuller* planet', subtitle: 'Sixty years of people, in four charts', icon: 'earth', background: 'network' });
  await t('add_template', { template: 'chart', title: 'The world *more than doubled*', chart: 'area', data: 'Year,People\n1960,3.02\n1970,3.68\n1980,4.44\n1990,5.30\n2000,6.16\n2010,7.00\n2020,7.85', suffix: ' bn', source, say: 'In 1960 there were three billion of us. By 2020 there were almost eight.', name: 'The world' });
  await t('add_template', { template: 'chart', title: 'Eight large countries, *side by side*', chart: 'race', suffix: ' m', source, name: 'Race', data: 'Country,1960,1970,1980,1990,2000,2010,2020\nChina,667,818,981,1135,1263,1338,1411\nIndia,436,546,687,865,1058,1243,1403\nUnited States,181,205,227,250,282,309,332\nRussia,120,130,139,148,147,143,145\nJapan,93,103,117,123,127,128,126\nBrazil,72,95,121,149,174,194,209\nPakistan,46,60,82,116,155,199,235\nNigeria,45,56,74,97,126,167,214', say: 'India closes in on China, while Pakistan and Nigeria climb from the bottom of the list.' });
  await t('add_template', { template: 'chart', title: 'Nigeria grew *almost five times over*', chart: 'columns', suffix: ' m', source, name: 'Then and now', data: 'Country,People in 1960\nNigeria,45\nPakistan,46\nJapan,93\nRussia,120', seconds: 9, say: 'In 1960 Japan had twice as many people as Nigeria. Sixty years later it is the other way round.', cues: [{ at: 4.1, do: 'data', text: 'Country,People in 2020\nNigeria,214\nPakistan,235\nJapan,126\nRussia,145' }, { at: 6, do: 'highlight', target: 'Nigeria' }, { at: 6.2, do: 'note', target: 'Nigeria', text: '4.7 times as many' }] });
  await t('add_template', { template: 'stat', number: '7.85 bn', title: 'people shared the planet in 2020', subtitle: 'World Bank', icon: 'users' });
  await t('add_sound', { music: 'wonder', volume: 0.4, fade_out: 1.5 });
});

await make('explainer', { name: 'Why a cache is fast', width: 1280, height: 720, fps: 30, captions: true }, { theme: 'blueprint', font: 'sans' }, async (t) => {
  await t('add_template', { template: 'title', title: 'Why a *cache* is fast', subtitle: 'One small shelf, seventeen times quicker', icon: 'zap', background: 'grid' });
  await t('add_template', { template: 'diagram', title: 'Every question goes *all the way down*', name: 'Without a cache', diagram: 'App (smartphone) -> Server (server): ask\nServer -> Database (database): look up\nDatabase (database) | 100 ms', flow: 'right', seconds: 7.5, say: 'Without a cache, the server asks the database every single time.', cues: [{ at: 3, do: 'flow', target: 'App -> Server -> Database -> Server -> App', text: 'query' }] });
  await t('add_template', { template: 'diagram', title: 'A cache keeps *recent answers close*', name: 'With a cache', diagram: 'App (smartphone) -> Server (server): ask\nServer -> Cache (zap): first\nServer -> Database (database): only if missing\nCache (zap) | 1 ms\nDatabase (database) | 100 ms', flow: 'right', seconds: 9.5, say: 'Put a cache beside it, and most answers come back from there. The database is asked only when something is missing.', cues: [{ at: 3.2, do: 'highlight', target: 'App, Server, Cache' }, { at: 3.4, do: 'flow', target: 'App -> Server -> Cache -> Server -> App', text: 'hit' }, { at: 7.2, do: 'highlight', target: '' }] });
  await t('add_template', { template: 'code', title: 'In code it is *four more lines*', name: 'In code', language: 'typescript', file: 'user.ts', code: 'async function user(id: string) {\n  const row = await db.find(id);\n  return row;\n}', seconds: 9, say: 'Look in the cache first. If it is there, you are done. If not, fetch it once and keep it.', cues: [{ at: 2, do: 'code', text: 'async function user(id: string) {\n  const known = cache.get(id);\n  if (known) return known;\n\n  const row = await db.find(id);\n  cache.set(id, row);\n  return row;\n}' }, { at: 3.6, do: 'highlight', target: '2-3' }, { at: 5.8, do: 'highlight', target: '5-6' }] });
  await t('add_template', { template: 'formula', title: 'How long does it take *on average?*', name: 'On average', tex: 'T = h \\, c + (1 - h) \\, d', items: ['h: share of hits', 'c: cache time', 'd: database time'], seconds: 10, say: 'With ninety five hits in a hundred, the average falls from a hundred milliseconds to about six.', cues: [{ at: 4.4, do: 'tex', text: 'T = 0.95 \\cdot 1 + 0.05 \\cdot 100' }, { at: 6.8, do: 'tex', text: 'T = 5.95 \\text{ ms}' }] });
  await t('add_template', { template: 'plot', title: 'The last few hits *matter most*', name: 'The last few hits', functions: '1/(x + 100(1 - x)) * 100 : times faster', x_range: [0, 1], y_range: [0, 105], seconds: 8.5, say: 'And the curve is steep at the end: going from ninety to ninety nine percent makes it five times faster again.', cues: [{ at: 3, do: 'point', text: 'x = 0.9' }, { at: 4.6, do: 'point', text: 'x = 0.95' }, { at: 6.2, do: 'point', text: 'x = 0.99' }] });
  await t('add_template', { template: 'bullets', title: 'Remember', items: ['Keep answers close (zap): Near memory beats far storage', 'Count your hits (gauge): The last few percent matter most', 'Know when to forget (refresh-cw): Old answers must go'] });
  await t('add_sound', { music: 'tech', volume: 0.32, fade_out: 1.5 });
});

await make('promo', { name: 'Studio promo', width: 720, height: 1280, fps: 30 }, { theme: 'sunrise' }, async (t) => {
  await t('add_template', { template: 'quote', title: 'You have a story. *Make it move.*', background: 'flow', name: 'Make it move' });
  await t('add_template', { template: 'feature', title: 'A studio *in your browser*', subtitle: 'Nothing to install', transition: 'push', screen: 'brand: Animation Studio\nimage: The bay at night\ntabs: Scenes | Cast | Sound\nlist: The bay (film) = 6 s | The lamp room (film) = 6.5 s | The storm (film) = 6 s\nbutton: Play', cues: [{ at: 2.4, do: 'tap', target: 'Cast' }] });
  await t('add_template', { template: 'cards', title: 'Made for *makers*', transition: 'push', items: ['Offline (wifi): Works with no network', 'Crew (bot): AI agents that draw, time and score', 'Yours (download): Exports MP4, WebM and GIF'] });
  await t('add_template', { template: 'stat', number: '7', title: 'ways to export your film', icon: 'film', transition: 'zoom' });
  await t('add_template', { template: 'logo', title: '2D Animation', subtitle: 'Draw it. Move it. Share it.', icon: 'film' });
  await t('add_template', { template: 'end', title: 'Open it *now*', subtitle: 'sloth-os.github.io/2D-Animation' });
  await t('add_sound', { music: 'upbeat', volume: 0.5, fade_out: 1.2 });
});

await make('demo', { name: 'Harbor: your first report', width: 1280, height: 720, fps: 30, captions: true }, { theme: 'mint' }, async (t) => {
  const side = 'side: Overview (layout-dashboard) | Reports (chart-column) | Team (users) | Settings (settings)', app = `page: Overview\nbrand: Harbor\n${side}\ntitle: Good morning, Ada\nstats: Boats in = 24 (+4) | Berths free = 7 (-4) | Fees today = $3,180 (+9%)\nchart: Arrivals this week = 14,18,12,21,19,26,24\npage: Reports\ntitle: Reports\nlist: Weekly summary (file-text) = Monday | Fees by month (file-text) = 1 December\nbutton: New report\npage: New report\ntitle: New report\ninput: Name = Give it a name\ntoggle: Send it every Monday = off\ntoggle: Include fees = on\nbutton: Create report | Cancel\npage: All reports\ntitle: Reports\nlist: Berths in December (file-text) = just now | Weekly summary (file-text) = Monday | Fees by month (file-text) = 1 December\nbutton: New report`;
  await t('add_template', { template: 'title', title: 'Your first report in *Harbor*', subtitle: 'In under a minute', icon: 'ship', background: 'flow' });
  await t('add_template', { template: 'screen', name: 'Make a report', screen: app, url: 'harbor.example', seconds: 19, background: 'flow', cues: [{ at: 2.2, do: 'tap', target: 'Reports' }, { at: 5, do: 'tap', target: 'New report', text: 'New report' }, { at: 7.6, do: 'type', target: 'Name', text: 'Berths in December' }, { at: 11, do: 'tap', target: 'Send it every Monday' }, { at: 13.4, do: 'tap', target: 'Create report', text: 'All reports' }, { at: 13.9, do: 'toast', text: 'Report created' }] });
  for (const [at, text] of [[0.6, 'Open Reports from the menu.'], [4, 'Press New report.'], [6.6, 'Give it a name.'], [10, 'Switch on the Monday mail.'], [12.6, 'Then create it. That is all.']] as const) await t('add_dialogue', { scene: 'Make a report', text, at });
  await t('add_sound', { scene: 'Make a report', effect: 'keys', at: 7.8, seconds: 1.3, volume: 0.35 });
  await t('add_template', { template: 'feature', title: 'It works on *your phone* too', subtitle: 'The same report, wherever you are', name: 'On the phone', screen: 'brand: Harbor\nnav: Overview (layout-dashboard) | Reports (chart-column) | Team (users)\ntitle: Berths in December\nstats: Free = 7 | Taken = 41\nline: Free each day = 12,11,9,10,8,6,7', seconds: 5.5 });
  await t('add_template', { template: 'end', title: 'Now make *yours*', subtitle: 'harbor.example' });
  await t('add_sound', { music: 'calm', volume: 0.4, fade_out: 1.5 });
});
