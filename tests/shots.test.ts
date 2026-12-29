import { describe, expect, it } from 'vitest';
import { newClip, newLayer, newProject, newScene } from '../src/engine/defaults.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import type { Project } from '../src/engine/types.ts';
import { goBack, keepVersion, print } from '../src/notes/versions.ts';
import { boardPage, planOf, readShots, rows, setSteps, setTask, shotsTable, standing } from '../src/notes/shots.ts';
import { Store } from '../src/state/store.ts';
import { host } from './help.ts';

const film = (n = 3): Project => { const p = newProject({ name: 'Fir' }); p.scenes = Array.from({ length: n }, (_, i) => newScene(p, { name: `S${i + 1}`, duration: 48, note: i ? '' : '=Runs, "fast"' })); return p; };
const codes = (p: Project) => rows(p).map((r) => r.code);
describe('the shot list', () => {
  it('gives every shot a number that stays when the film is cut anew', () => {
    const s = new Store(film()); expect(codes(s.project)).toEqual(['010', '020', '030']); const [a, , c] = s.project.scenes.map((x) => x.id);
    s.update('x', (d) => setTask(d as Project, [a], 'Sound', { who: 'Ann' })); s.update('x', (d) => { d.scenes.splice(1, 0, newScene(s.project)); d.scenes.unshift(newScene(s.project)); d.scenes.push(newScene(s.project)); }); expect(codes(s.project)).toEqual(['005', '010', '015', '020', '030', '040']);
    s.update('x', (d) => { d.plan = planOf(d as Project); d.scenes.reverse(); }); expect(codes(s.project)).toEqual(['040', '030', '020', '015', '010', '005']); s.update('x', (d) => { d.scenes = d.scenes.filter((x) => x.id !== c); d.scenes.push(newScene(s.project)); }); expect(new Set(codes(s.project)).size).toBe(6); expect(codes(s.project)).not.toContain('030');
    const p = film(2); p.plan = { steps: ['A'], shots: { [p.scenes[0].id]: { code: '010', tasks: {} }, [p.scenes[1].id]: { code: '011', tasks: {} } } }; p.scenes.splice(1, 0, newScene(p), newScene(p)); expect(codes(p)).toEqual(['010', '010A', '010B', '011']);
  });
  it('says what is late, what changed after it was done, and who has how much', () => {
    const p = film(), [a, b, c] = p.scenes.map((s) => s.id); p.audio = [newClip({ track: 'dialogue', sceneId: a, start: 0, duration: 20, text: 'Hello', source: { type: 'silent' } })]; setTask(p, [a, b], 'Animation', { who: 'Ann', due: '2027-01-10', days: 2 }); setTask(p, [c], 'Animation', { state: 'none' }); setTask(p, [a], 'Animation', { state: 'done' });
    const at = (day: string) => standing(rows(p, day)); expect(at('2027-01-10')).toMatchObject({ tasks: 11, done: 1, late: 0, changed: 0 }); expect(at('2027-01-11').people).toEqual([{ who: 'Ann', open: 1, days: 2, late: 1, next: '2027-01-10' }, { who: '', open: 9, days: 0, late: 0 }]);
    p.scenes[0].name = 'Other name'; expect(at('2027-01-01').changed).toBe(0); p.scenes[0].layers.push(newLayer('New', { type: 'image', assetId: 'x', width: 1, height: 1 }, 0, 0)); expect(at('2027-01-01').changed).toBe(1); setTask(p, [a], 'Animation', { state: 'done' }); expect(at('2027-01-01').changed).toBe(0); p.audio[0].text = 'Bye'; expect(at('2027-01-01').changed).toBe(1);
    expect(() => setTask(p, [a], 'Nope', {})).toThrow(/There are: Layout/); expect(() => setTask(p, [a], 'Sound', { due: 'soon' })).toThrow(/2027/); setTask(p, [a], 'Animation', { who: '', due: '', days: 0 }); expect(p.plan!.shots[a].tasks.Animation).toMatchObject({ state: 'done' }); expect(p.plan!.shots[a].tasks.Animation.who).toBeUndefined();
  });
  it('goes to a spreadsheet and comes back', () => {
    const p = film(), [a, b] = p.scenes.map((s) => s.id); setTask(p, [a], 'Layout', { who: 'Ann, junior', due: '2027-01-10', days: 1.5, state: 'review' }); setTask(p, [b], 'Sound', { state: 'done' }); const text = shotsTable(p), q = film(); q.scenes = p.scenes; expect(readShots(q, text)).toMatchObject({ shots: 3, odd: [] }); expect(q.plan!.shots[a].tasks.Layout).toEqual({ state: 'review', who: 'Ann, junior', due: '2027-01-10', days: 1.5 }); expect(q.plan!.shots[b].tasks.Sound.state).toBe('done'); expect(shotsTable(q)).toBe(text); expect(text).toContain(`"'=Runs, ""fast"""`);
    const r = readShots(p, 'shot;animation;Animation, who;Animation, due;Inking;Inking, who\n10;In work;Bo;1/20/2027;to do;Cy\n20;Finished;;20.1.2027;;\n99;Done;;;;'.replace(/;/g, '\t')); expect(r.shots).toBe(2); expect(r.odd).toHaveLength(2); expect(p.plan!.steps).toEqual(['Animation', 'Inking']); expect(p.plan!.shots[a].tasks.Animation).toEqual({ state: 'doing', who: 'Bo', due: '2027-01-20' }); expect(p.plan!.shots[a].tasks.Inking.who).toBe('Cy'); expect(p.plan!.shots[b].tasks.Animation.due).toBe('2027-01-20'); expect(() => readShots(p, 'a,b\n1,2')).toThrow(/Shot/);
  });
  it('is kept in the film, is not part of a version, and nothing strange gets into it', async () => {
    const p = film(), was = await print(p), id = p.scenes[0].id; setTask(p, [id], 'Layout', { who: 'Ann', state: 'done' }); expect(await print(p)).toBe(was); expect(sanitize(JSON.parse(JSON.stringify(p))).plan).toEqual(p.plan); const { version } = await keepVersion(p, []); expect(version.project.plan).toBeUndefined(); goBack(p, version); expect(p.plan!.shots[id].tasks.Layout.who).toBe('Ann');
    const odd = sanitize({ ...JSON.parse(JSON.stringify(p)), plan: { steps: ['A', 'A', 3, ''], shots: { [id]: { code: '1', tasks: { A: { state: 'x', due: 'soon', days: -1, who: 5 } } }, b: { code: '1' }, '<x>': { code: '2' }, c: 4 } } }); expect(odd.plan).toEqual({ steps: ['A'], shots: { [id]: { code: '1', tasks: { A: { state: 'todo' } } } } });
    expect(sanitize({ ...JSON.parse(JSON.stringify(p)), plan: { steps: [] } }).plan).toBeUndefined();
  });
  it('is there for the crew and for paper', async () => {
    const { ok, run, store } = host(film()); await ok('set_shots', { steps: ['Boards', 'Film'], set: [{ step: 'film', who: 'Ann', due: '2027-02-01' }, { scenes: [2], step: 'Boards', state: 'done' }] }); const g = await ok('get_shots', { open_only: true, who: 'ann' }); expect(g.done).toBe('1 of 6'); expect(g.shots.map((x: { shot: string; work: unknown }) => [x.shot, x.work])[1]).toEqual(['020', [{ step: 'Film', state: 'todo', who: 'Ann', due: '2027-02-01' }]]); expect((await run('set_shots', { set: [{ step: 'Ink', who: 'x' }] })).isError).toBe(true);
    store.update('x', (d) => { d.scenes[0].name = '<b>'; }); const page = boardPage(store.project, { [store.project.scenes[0].id]: 'data:image/jpeg;base64,AA==' }); expect(page).toContain('010 &lt;b&gt;'); expect(page).toContain('src="data:image/jpeg;base64,AA=="'); expect(page).toContain('3 shots'); const p = film(); setSteps(p, ['One', ' One ', 'Two']); expect(p.plan!.steps).toEqual(['One', 'Two']); expect(() => setSteps(p, [''])).toThrow();
  });
});
