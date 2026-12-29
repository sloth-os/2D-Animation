// @vitest-environment happy-dom
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { newCharacter, newClip, newLayer, newProject, newScene } from '../src/engine/defaults.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import type { Project } from '../src/engine/types.ts';
import { brief, inOrder, makeNote, notesTable, readNotes, readTable, takeIn } from '../src/notes/notes.ts';
import { base64, pageData, reviewPageParts } from '../src/notes/page.ts';
import { compare, goBack, keepVersion, nextName, print, sameMoment } from '../src/notes/versions.ts';
import { packFilm, unpackFilm } from '../src/storage/package.ts';
import { host } from './help.ts';

const shape = (name: string) => newLayer(name, { type: 'shape', kind: 'ellipse', width: 40, height: 40, fill: '#ff0000', stroke: '', strokeWidth: 0, sides: 5, radius: 0 }, 50, 50);
function film(): Project { const p = newProject({ id: 'prj_a', name: 'Fir </script>', width: 320, height: 180, fps: 24 }); p.scenes = ['One', 'Two', 'Three', 'Four'].map((name, i) => ({ ...newScene(p, { name, duration: 48 }), id: `s${i + 1}` })); p.scenes[1].layers.push(shape('Ball')); p.characters = [newCharacter('Oda')]; p.audio = [newClip({ id: 'l1', name: 'x', track: 'dialogue', sceneId: 's2', start: 5, duration: 20, text: 'Good morning', source: { type: 'silent' } })]; return p; }

describe('notes', () => {
  it('stay with their scene when the film is cut anew', () => {
    const p = film(); p.notes = [makeNote(p, { frame: 60, text: 'Slower', by: 'Ann', spot: [0.5, 0.25] }), makeNote(p, { frame: 0, text: 'Lovely', by: 'Ann', whole: true })]; expect(p.notes[0]).toMatchObject({ sceneId: 's2', frame: 12 });
    p.scenes.unshift({ ...newScene(p, { name: 'New', duration: 24 }), id: 's0' }); expect(inOrder(p).map((x) => x.at)).toEqual([null, 84]); p.scenes = p.scenes.filter((s) => s.id !== 's2'); expect(inOrder(p)[1].at).toBeNull();
    expect(sanitize(JSON.parse(JSON.stringify(p))).notes).toHaveLength(2); expect(notesTable(p)).toContain('Whole film,Lovely,Ann'); expect(brief(film(), p.notes)).toContain('scene 2, 0.50 s into it');
  });
  it('come back from a review copy once, and never from another film', () => {
    const p = film(), n = makeNote(p, { frame: 60, text: 'Slower', by: 'Ann' }), file = JSON.stringify({ format: '2d-animation-notes', version: 1, film: p.id, notes: [n, { text: '' }, { ...n, id: 'nte_bad<', spot: [5, -1], state: 'nonsense' }], approvals: [{ by: 'Ann', at: '2026-12-29', verdict: 'approved', version: 'v1', print: 'x' }, { verdict: 'approved' }] });
    const c = readNotes(p, file); expect(c.notes).toHaveLength(2); expect(c.notes[1]).toMatchObject({ spot: [1, 0], state: 'open' }); expect(c.approvals).toHaveLength(1); expect(takeIn(p, c)).toBe(2); expect(takeIn(p, c)).toBe(0); expect(p.notes).toHaveLength(1);
    expect(() => readNotes({ ...p, id: 'other' }, file)).toThrow(/another film/); expect(() => readNotes(p, '{"a":1}')).toThrow(/no notes/);
  });
  it('come from the table of another review tool', () => {
    const c = readNotes(film(), '\ufeffComment,Commenter,Timecode In\r\n"Too fast, I think",Ben,00:00:02:12\r\nLouder,Ben,01:00:04:00\r\nGood,Eva,\r\n'); expect(c.notes.map((n) => [n.text, n.by, n.sceneId, n.frame])).toEqual([['Too fast, I think', 'Ben', 's2', 12], ['Louder', 'Ben', 's3', 0], ['Good', 'Eva', null, 0]]);
    expect(readTable('a;b\n"x;""y""";2')).toEqual([['a', 'b'], ['x;"y"', '2']]); expect(() => readNotes(film(), 'a,b\n1,2')).toThrow(/no column/);
  });
  it('are written, answered and settled by the crew', async () => {
    const { ok, run, store } = host(film()), { id } = await ok('add_note', { text: 'The ball is late', scene: 2, at: 0.5, across: 25, down: 50, by: 'Ann' }); expect(store.project.notes![0]).toMatchObject({ sceneId: 's2', frame: 12, spot: [0.25, 0.5] });
    expect((await ok('get_notes')).notes[0]).toMatchObject({ scene: 2, seconds: 0.5, film_seconds: 2.5, across: 25 }); expect(await ok('settle_note', { id, answer: 'It comes half a second earlier.', done: true })).toEqual({ open: 0 }); expect((await ok('get_notes')).notes).toEqual([]); expect((await run('settle_note', { id: 'x', answer: 'y' })).isError).toBe(true);
  });
});

describe('versions', () => {
  it('say what has changed, in words', () => {
    const a = film(), b = structuredClone(a); b.scenes = [b.scenes[0], b.scenes[2], b.scenes[1], { ...newScene(b, { name: 'End', duration: 24 }), id: 's9' }]; b.scenes[2].layers[0].transform.x.value = 200; b.scenes[2].layers.push(shape('Star')); b.audio[0].text = 'Good evening'; b.characters[0].look.hair = '#123456';
    const said = compare(a, b).map((c) => `${c.kind} ${c.scene} ${c.text}`); expect(said).toEqual(['changed null It lasts 7 s; it was 8 s', 'changed null Oda looks different', 'moved 3 Was scene 2', 'changed 3 Star added', 'changed 3 Ball moves differently', 'added 4 New: End, 1 s', 'gone 4 Four is gone', 'changed 3 “Good evening” replaces “Good morning”']);
    expect(compare(a, structuredClone(a))).toEqual([]); expect(sameMoment(a, 60, b)).toBe(108); expect(sameMoment(a, 150, b)).toBeNull();
  });
  it('are the same film only when nothing differs, whatever was said about it', async () => {
    const p = film(), { version, fresh } = await keepVersion(structuredClone(p), []); expect([version.name, fresh]).toEqual(['v1', true]); p.notes = [makeNote(p, { frame: 0, text: 'x', by: 'y' })]; expect(await print(p)).toBe(version.print); expect((await keepVersion(p, [version])).fresh).toBe(false);
    p.scenes[0].name = 'Other'; expect(await print(p)).not.toBe(version.print); expect(nextName([{ name: 'v1' }, { name: 'v12' }, { name: 'Cut for Ann' }])).toBe('v13'); await expect(keepVersion(p, [version], { name: 'v1' })).rejects.toThrow(/already/); goBack(p, version); expect(p.scenes[0].name).toBe('One'); expect(p.notes).toHaveLength(1);
  });
  it('travel in the film’s own file, with material that only they use', async () => {
    const p = film(), old = structuredClone(p); old.assets = [{ id: 'ast_old', name: 'Old', kind: 'image', mime: 'image/png', size: 3, createdAt: '', provenance: { origin: 'imported' } }]; const { version } = await keepVersion(old, []), back = unpackFilm(packFilm(p, new Map([['ast_old', new Uint8Array([1, 2, 3])]]), [version])); expect(back.versions).toHaveLength(1); expect(back.versions[0].project.assets[0].id).toBe('ast_old'); expect([...back.material.get('ast_old')!]).toEqual([1, 2, 3]);
    const file = join(mkdtempSync(join(tmpdir(), 'ver-')), 'a.2dfilm'), h = await Headless.open(file); await h.versions.keep({}); h.store.update('x', (d) => { d.scenes[0].duration = 30; }); expect((await h.versions.keep({ note: 'Shorter' })).name).toBe('v2'); h.close(); const again = await Headless.open(file); expect((await again.versions.list()).map((v) => v.name)).toEqual(['v1', 'v2']); expect(again.store.project.job?.version).toBe('v2'); again.close();
  });
});

describe('the review page', () => {
  it('holds the film’s words as words, and the film in pieces', () => {
    const [head, tail] = reviewPageParts(pageData(film(), 'abc', { words: '</script><img src=x onerror=alert(1)>' }), null); expect(head.match(/<\/script>/g)).toHaveLength(1); expect(head).not.toContain('<img'); expect(head).toContain("default-src 'none'"); expect(tail).toContain('</html>');
    const bytes = Uint8Array.from({ length: 2_500_001 }, (_, i) => i * 7), text = [...base64(bytes)].join(''); expect(Buffer.from(text, 'base64').equals(Buffer.from(bytes))).toBe(true);
  });
  it('lets somebody write a note on a spot, take it back, and approve', async () => {
    const p = film(); p.name = 'Fir'; p.notes = [makeNote(p, { frame: 60, text: 'An old one', by: 'Eva' })]; const [head, tail] = reviewPageParts(pageData(p, 'abc', { old: true }), null), html = head + tail, body = html.slice(html.indexOf('<header>'), html.lastIndexOf('<script>')), code = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
    document.body.innerHTML = body; localStorage.clear(); const $ = (id: string) => document.getElementById(id) as any; HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: () => () => {}, set: () => true })) as never; $('v').pause = () => {}; Object.defineProperty($('v'), 'paused', { value: true }); $('ink').getBoundingClientRect = () => ({ left: 0, top: 0, width: 320, height: 180 }); $('ink').setPointerCapture = () => {};
    new Function(code)(); expect($('list').textContent).toContain('An old one'); $('v').currentTime = 2.51; const point = { clientX: 80, clientY: 90, pointerId: 1 }; $('ink').onpointerdown(point); $('ink').onpointerup(point); $('text').value = 'Make it blue'; $('say').onsubmit({ preventDefault() {} }); await new Promise((r) => setTimeout(r)); expect($('told').textContent).toMatch(/name first/);
    $('name').value = 'Ann'; $('say').onsubmit({ preventDefault() {} }); await new Promise((r) => setTimeout(r)); expect($('count').textContent).toBe('(2)'); $('yes').click(); await new Promise((r) => setTimeout(r)); expect($('told').textContent).toContain('You approved v1'); const kept = JSON.parse(localStorage.getItem('notes:prj_a:abc')!); expect(kept.mine[0]).toMatchObject({ sceneId: 's2', frame: 12, spot: [0.25, 0.5], text: 'Make it blue', by: 'Ann' });
    const c = readNotes(p, JSON.stringify({ format: '2d-animation-notes', film: p.id, notes: kept.mine, approvals: kept.said })); expect(takeIn(p, c)).toBe(2); expect(p.approvals![0]).toMatchObject({ by: 'Ann', verdict: 'approved', print: 'abc' });
  });
});
