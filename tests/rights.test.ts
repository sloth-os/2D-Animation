import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { forbidden, holdings, machineShare, markFor, noteHand, rightsPage, rightsTable } from '../src/deliver/rights.ts';
import { newClip, newLayer, newProject, newScene } from '../src/engine/defaults.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import type { Asset, Project } from '../src/engine/types.ts';
import { print } from '../src/notes/versions.ts';
import { host } from './help.ts';

const asset = (id: string, kind: Asset['kind'], provenance: Asset['provenance'], more: Partial<Asset> = {}): Asset => ({ id, name: id, kind, mime: kind === 'image' ? 'image/png' : 'audio/wav', size: 1, createdAt: '2026-12-29T00:00:00Z', provenance, ...more });
function film(): Project {
  const p = newProject({ name: 'Fir & <Co>', width: 320, height: 180 }); p.scenes = [newScene(p, { name: 'One', duration: 24 })];
  p.assets = [asset('ast_hut', 'image', { origin: 'gateway', model: 'seedream-5', prompt: 'A hut', costUsd: 0.045 }), asset('ast_logo', 'image', { origin: 'imported' }), asset('ast_line', 'audio', { origin: 'recorded' }), asset('ast_song', 'audio', { origin: 'gateway', model: 'lyria', costUsd: 0.04 }), asset('ast_spare', 'image', { origin: 'imported' })];
  p.scenes[0].layers = ['ast_hut', 'ast_logo'].map((assetId) => newLayer(assetId, { type: 'image', assetId, width: 100, height: 60 }, 160, 90)); p.audio = [newClip({ track: 'dialogue', sceneId: p.scenes[0].id, start: 0, duration: 20, text: 'Hello', source: { type: 'asset', assetId: 'ast_line' } }), newClip({ track: 'music', sceneId: null, start: 0, duration: 24, source: { type: 'asset', assetId: 'ast_song' } })]; return p;
}
describe('rights and the use of AI', () => {
  it('knows what is in the film, where, and what is open about it', () => {
    const p = film(), all = holdings(p); expect(all.map((h) => [h.asset.id, h.kind, h.how, h.where.join(), h.open.length])).toEqual([['ast_hut', 'Picture', 'generated', 'scene 1', 0], ['ast_logo', 'Picture', 'imported', 'scene 1', 1], ['ast_line', 'Voice', 'recorded', 'scene 1', 1], ['ast_song', 'Sound', 'generated', 'whole film', 0]]);
    p.assets[1].rights = { licence: 'Bought', until: '2026-01-01' }; p.assets[2].rights = { person: 'Ann' }; expect(holdings(p, false, '2026-12-29').flatMap((h) => h.open)).toEqual(['It could be used until 2026-01-01', 'Ann’s consent is not written down']); expect(holdings(p, true)).toHaveLength(5);
  });
  it('says it for people, for tables, and for machines', () => {
    const p = film(); expect(machineShare(newProject()).credit).toBe('No generative AI was used in making this film.'); expect(machineShare(p)).toMatchObject({ credit: 'Pictures and music and sounds in this film were made with the help of generative AI.', source: 'compositeWithTrainedAlgorithmicMedia', models: ['seedream-5', 'lyria'] }); noteHand(p, 'some-model', 'A story', '2026-12-29'); noteHand(p, 'some-model', 'A story', '2026-12-30'); expect(p.hands).toEqual([{ model: 'some-model', did: 'A story', first: '2026-12-29', last: '2026-12-30', times: 2 }]); expect(machineShare(p).credit).toMatch(/, and so were parts of its script and direction\.$/);
    const page = rightsPage(p); expect(page).toContain('Fir &amp; &lt;Co&gt;'); expect(page).toContain('2 of 4 pieces have something open'); expect(rightsTable(p)).toContain('ast_hut,Picture,Generated,seedream-5,A hut,0.045,scene 1');
    const box = markFor(p); expect(new DataView(box.buffer).getUint32(0)).toBe(box.length); const x = new TextDecoder().decode(box.subarray(24)); expect(new TextDecoder().decode(box.subarray(4, 8))).toBe('uuid'); expect(x).toContain('digitalsourcetype/compositeWithTrainedAlgorithmicMedia'); expect(x).toContain('Fir &amp; &lt;Co&gt;');
  });
  it('keeps to what the client allows before anything is made', async () => {
    const p = film(); p.machines = { never: ['voice'], models: ['seedream-5'], allowed: 'Ann, 3 December' }; expect(forbidden(p, 'voice')).toMatch(/voices made by a machine \(Ann, 3 December\)/); expect(forbidden(p, 'picture', 'other')).toMatch(/may only use seedream-5/); expect(forbidden(p, 'picture')).toMatch(/name one/); expect(forbidden(p, 'picture', 'Seedream-5')).toBeNull(); expect(forbidden(p, 'writing')).toBeNull(); expect(forbidden(film(), 'video')).toBeNull();
    const { run, ok } = host(p, {} as never); expect((await run('generate_speech', { line: p.audio[0].id })).text).toMatch(/voices made by a machine/); expect((await ok('get_rights', { open_only: true })).material.map((m: { id: string }) => m.id)).toEqual(['ast_logo', 'ast_line']);
    expect(await ok('set_rights', { assets: ['ast_logo'], owner: 'Fir', licence: 'Own work' })).toEqual({ still_open: 1 }); expect((await run('set_rights', { assets: ['ast_logo'], until: 'soon' })).isError).toBe(true); expect((await run('set_rights', { assets: ['nope'] })).isError).toBe(true); expect((await ok('check_delivery', { to: 'social' })).look_at.join()).toMatch(/1 piece has something open/);
  });
  it('is kept in the film, and does not make another film of it', async () => {
    const p = film(), was = await print(p); p.assets[1].rights = { owner: 'Fir', licence: 'Own' }; p.machines = { never: ['video'], models: [] }; expect(await print(p)).toBe(was); const q = sanitize(JSON.parse(JSON.stringify(p))); expect(q.assets[1].rights).toEqual({ owner: 'Fir', licence: 'Own' }); expect(q.machines).toEqual(p.machines); expect(sanitize({ ...JSON.parse(JSON.stringify(p)), machines: { never: ['x', 'voice'], models: 'y' }, hands: [{}, { model: 'm' }] })).toMatchObject({ machines: { never: ['voice'], models: [] }, hands: [{ model: 'm', times: 1 }] });
  });
  it.skipIf(!!spawnSync('ffmpeg', ['-version']).error)('marks a finished film, which still plays', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mark-')), h = await Headless.open(join(dir, 'a.2dfilm')); h.store.update('x', (d) => { d.scenes[0].duration = 6; }); await h.render(join(dir, 'a.mp4'), 90); h.close(); expect(readFileSync(join(dir, 'a.mp4')).toString('latin1')).toContain('digitalsourcetype/digitalCreation'); expect(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', '-select_streams', 'v', join(dir, 'a.mp4')]).toString().trim()).toBe('6');
  }, 20000);
});
