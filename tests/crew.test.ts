import { createModels } from '@earendil-works/pi-ai';
import { fauxAssistantMessage as say, fauxProvider, fauxToolCall as call, type FauxResponseFactory } from '@earendil-works/pi-ai/providers/faux';
import { describe, expect, it } from 'vitest';
import { mendArguments, Team, type Approval } from '../src/agents/team.ts';
import { ON_GATEWAY, ON_PICTURES, ROLES } from '../src/agents/roles.ts';
import { allTools } from '../src/tools/registry.ts';
import { newAsset } from '../src/engine/defaults.ts';
import { pastTheSet } from '../src/engine/check.ts';
import { mediaLayer } from '../src/tools/film-tools.ts';
import { host } from './help.ts';

/** A scripted model: it answers from what it is asked, so the crew's own logic is what gets tested. */
function crew(reply: FauxResponseFactory, approve: (a: Approval) => Promise<boolean> = async () => true, times = 60, connected = false) {
  const h = host(undefined, connected ? ({} as never) : null), faux = fauxProvider(), models = createModels(); models.setProvider(faux.provider); faux.setResponses(Array(times).fill(reply));
  const team = new Team({ brain: { model: faux.getModel(), stream: models.streamSimple.bind(models) as never, sees: false }, host: h.h, tools: allTools, approve, onChange: () => {} });
  return { ...h, team, faux };
}
const text = (c: any) => JSON.stringify(c.messages), tools = (c: any) => (c.messages[0].toolsAdded ?? []).map((t: any) => t.name) as string[], last = (c: any) => c.messages.at(-1);

describe('the crew', () => {
  it('knows only tools that exist', () => { for (const r of Object.values(ROLES)) for (const t of r.tools) if (t !== 'submit_review') expect(allTools.some((x) => x.name === t), `${r.id}: ${t}`).toBe(true); });
  it('lets the director delegate and hear back, as one undo step', async () => {
    const { team, store } = crew((c) => {
      if (tools(c).includes('delegate')) return last(c).role === 'user' ? say(call('delegate', { to: 'layout', task: 'Put a sunset in scene 1' })) : say('It is evening now.');
      return last(c).role === 'user' ? say(call('add_prop', { scene: '1', kind: 'sunset' })) : say('Placed the sunset.');
    });
    await team.ask('Make it evening'); expect(store.project.scenes[0].layers).toHaveLength(1); expect(store.past).toHaveLength(1);
    expect(team.entries.map((e) => `${e.who}:${e.kind}`)).toEqual(['person:say', 'director:tool', 'layout:tool', 'layout:say', 'director:say']); store.undo(); expect(store.project.scenes[0].layers).toHaveLength(0); expect(team.busy).toBe(false);
  });
  it('makes a film stage by stage, and fixes what the review finds', async () => {
    let reviews = 0; const fixes: string[] = [];
    const { team, store } = crew((c) => {
      const t = tools(c), all = text(c), done = last(c).role !== 'user';
      if (t.includes('submit_review')) return say(call('submit_review', ++reviews === 1 ? { approved: false, issues: [{ scene: '1', problem: 'Mina faces the wall', fix: 'Turn her' }] } : { approved: true, issues: [] }));
      if (done) return say('Done.');
      if (all.includes('Write this film')) return say([call('add_character', { name: 'Mina' }), call('update_scene', { scene: '1', name: 'Kitchen', note: 'Mina waits', seconds: 3 }), call('add_scene', { name: 'Street', note: 'Mina runs', seconds: 3 })]);
      if (all.includes('Stage scene')) return say([call('add_prop', { scene: /\(id ([\w-]+)\)/.exec(all)![1], kind: 'sunset' }), call('place_character', { scene: /\(id ([\w-]+)\)/.exec(all)![1], character: 'Mina' })]);
      if (all.includes('Fix these faults')) { fixes.push(all); return say('Turned.'); }
      return say('Nothing to add.');
    });
    await team.makeFilm({ idea: 'Mina is late', seconds: 6, style: '', voices: false, art: 'offline', pause: false });
    expect(team.entries.filter((e) => e.kind === 'error')).toEqual([]); expect(store.project.scenes.map((s) => [s.name, s.layers.length])).toEqual([['Kitchen', 2], ['Street', 2]]); expect(reviews).toBe(2); expect(fixes).toHaveLength(1); expect(store.past).toHaveLength(1);
  });
  it('asks a reviewer who only talks for the verdict', async () => {
    let asked = 0, reviews = 0; const { team } = crew((c) => {
      if (tools(c).includes('submit_review')) return text(c).includes('Now call submit_review') ? (reviews++, say(call('submit_review', { approved: true, issues: [] }))) : (asked++, say('I found several things. First of all'));
      return last(c).role !== 'user' ? say('Done.') : text(c).includes('Write this film') ? say(call('update_scene', { scene: '1', name: 'Quay', note: 'Nell waits', seconds: 3 })) : say('Nothing to add.');
    });
    await team.makeFilm({ idea: 'Nell waits', seconds: 3, style: '', voices: false, art: 'offline', pause: false }); expect([asked, reviews]).toEqual([1, 1]);
  });
  it('casts the voices before anybody is staged, stages place after place, and offers no pictures', async () => {
    const order: string[] = []; const { team, store } = crew((c) => {
      const t = tools(c), all = text(c); if (t.includes('submit_review')) return say(call('submit_review', { approved: true, issues: [] })); if (last(c).role !== 'user') return say('Done.');
      if (all.includes('Write this film')) return say([call('update_scene', { scene: '1', name: 'Quay', note: 'Nell waits', seconds: 3 }), call('add_dialogue', { scene: '1', at: 0.2, text: 'Where are they now?' }), call('add_dialogue', { scene: '1', at: 1, text: 'Out at sea, all of them.' }), call('add_scene', { name: 'Quay at night', note: 'Nell waits', seconds: 2 })]);
      const job = ['Cast the voices', 'Stage scene', 'Animate scene', 'Do the sound'].find((q) => all.includes(q)); if (job) order.push(job.startsWith('Stage') ? `stage${all.includes('copy_set first') ? ' with a set to take over' : ''}` : job);
      expect(t).not.toContain('generate_image'); expect(t).not.toContain('rig_picture'); if (job === 'Cast the voices') expect(t).toContain('generate_speech'); return say('Done.');
    }, undefined, 60, true);
    await team.makeFilm({ idea: 'Nell waits', seconds: 5, style: '', voices: true, art: 'offline', pause: false }); expect(team.entries.filter((e) => e.kind === 'error')).toEqual([]);
    expect(order).toEqual(['Cast the voices', 'stage', 'stage with a set to take over', 'Animate scene', 'Animate scene', 'Do the sound']);
    const [a, b] = store.project.audio, s = store.project.scenes[0]; expect(b.start).toBeGreaterThan(a.start + a.duration); expect(s.duration).toBeGreaterThan(b.start + b.duration);
  });
  it('paints each place once, with room for the camera, and stages in front of the painting', async () => {
    const asked: string[] = []; const { team, store } = crew((c) => {
      const t = tools(c), all = text(c); if (t.includes('submit_review')) return say(call('submit_review', { approved: true, issues: [] })); if (last(c).role !== 'user') return say('Done.');
      if (all.includes('Write this film')) return say([call('update_scene', { scene: '1', name: 'Quay', note: 'Nell waits', seconds: 3 }), call('add_scene', { name: 'Quay at night', note: 'Nell waits', seconds: 2 })]);
      if (all.includes('Stage scene')) { asked.push(all); const id = /\(id ([\w-]+)\)/.exec(all)![1]; return asked.length === 2 ? say(call('copy_set', { from: '1', to: id })) : say('Done.'); }
      if (all.includes('wants painted places')) { expect(t).toContain('generate_image'); const a = newAsset({ name: 'Quay', kind: 'image', mime: 'image/png', size: 9, width: 1920, height: 1080, provenance: { origin: 'imported' } }); store.update('Paint', (d) => { d.assets.push(a); d.scenes[0].layers.unshift(mediaLayer(store.project, a, { fill_picture: true }) as never); }); }
      return say('Done.');
    }, undefined, 60, true);
    await team.makeFilm({ idea: 'Nell waits', seconds: 5, style: '', voices: false, art: 'generated', pause: false }); expect(team.entries.filter((e) => e.kind === 'error')).toEqual([]);
    expect(asked).toHaveLength(2); expect(asked.every((a) => a.includes('The place is painted'))).toBe(true); expect(asked[1]).toContain('copy_set first');
    const p = store.project; expect(p.scenes.map((s) => s.layers.map((l) => [l.content.type, l.transform.scaleX.value]))).toEqual([[['image', 1.2]], [['image', 1.2]]]);
    // It has room to follow somebody, and a camera that goes further is noticed.
    expect(pastTheSet(p, p.scenes[0])).toBeNull(); store.update('Pan', (d) => { d.scenes[0].camera.x.value = 1300; }); expect(pastTheSet(store.project, store.project.scenes[0])).toMatch(/right edge of "Quay"/);
  });
  it('has the characters drawn after the places, once each, and tries a second time', async () => {
    const asked: string[] = []; const { team, store } = crew((c) => {
      const t = tools(c), all = text(c); if (t.includes('submit_review')) return say(call('submit_review', { approved: true, issues: [] })); if (last(c).role !== 'user') return say('Done.');
      if (all.includes('Write this film')) return say([call('add_character', { name: 'Nell' }), call('add_character', { name: 'Rex', species: 'dog', stance: 'fours' }), call('update_scene', { scene: '1', name: 'Quay', note: 'Nell waits', seconds: 3 })]);
      if (all.includes('wants painted places')) { const a = newAsset({ name: 'Quay', kind: 'image', mime: 'image/png', size: 9, width: 1920, height: 1080, provenance: { origin: 'gateway' } }); store.update('Paint', (d) => { d.assets.push(a); d.scenes[0].layers.unshift(mediaLayer(store.project, a, { fill_picture: true }) as never); }); }
      if (all.includes('Have these characters drawn')) { expect(t).toContain('draw_character'); expect(t).not.toContain('make_set'); asked.push(all.slice(all.indexOf('Have these characters') - 120)); const part = { assetId: 'x', size: [9, 9], at: [0, 0], scale: [1, 1] }; if (asked.length === 2) store.update('Drawn', (d) => { d.characters[0].drawn = { heads: { calm: part }, body: part, arm: part, leg: part, farArm: part, farLeg: part } as never; }); }
      return say('Done.');
    }, undefined, 60, true);
    await team.makeFilm({ idea: 'Nell waits', seconds: 3, style: '', voices: false, art: 'generated', figures: true, pause: false }); expect(asked).toHaveLength(2); expect(asked[0]).toContain('Nell'); expect(asked[0]).not.toContain('Rex'); expect(asked[1]).toContain('not drawn yet');
  });
  it('has the things drawn when the scenes are staged, and asks the person, but no model', async () => {
    const asked: Approval[] = []; const { team, store } = crew((c) => {
      const all = text(c); if (tools(c).includes('submit_review')) return say(call('submit_review', { approved: true, issues: [] })); if (last(c).role !== 'user') return say('Done.'); expect(tools(c)).not.toContain('draw_things');
      if (all.includes('Write this film')) return say(call('update_scene', { scene: '1', name: 'Quay', note: 'A chair waits', seconds: 3 }));
      if (all.includes('wants painted places')) { const a = newAsset({ name: 'Quay', kind: 'image', mime: 'image/png', size: 9, width: 1920, height: 1080, provenance: { origin: 'gateway' } }); store.update('Paint', (d) => { d.assets.push(a); d.scenes[0].layers.unshift(mediaLayer(store.project, a, { fill_picture: true }) as never); }); }
      if (all.includes('Stage scene')) return say(call('add_prop', { scene: '1', kind: 'chair', name: 'Chair' })); return say('Done.');
    }, async (a) => { asked.push(a); return false; }, 60, true);
    await team.makeFilm({ idea: 'A chair waits', seconds: 3, style: '', voices: false, art: 'generated', figures: true, pause: false }); expect(asked[0]).toMatchObject({ title: 'Have the things drawn', args: { things: 'Chair' } }); expect(store.project.scenes[0].layers.some((l) => l.name === 'Chair')).toBe(true);
  });
  it('goes on where a crew had to stop, and leaves alone what is done', async () => {
    const asked: string[] = []; const { team, store } = crew((c) => { const all = text(c); if (tools(c).includes('submit_review')) return say(call('submit_review', { approved: true, issues: [] })); if (last(c).role === 'user') asked.push(['Write this film', 'Design the look', 'Stage scene \\"One', 'Stage scene \\"Two', 'Animate scene \\"One', 'Animate scene \\"Two', 'Do the sound'].find((q) => all.includes(q)) ?? '?'); return say('Done.'); });
    await allTools.find((t) => t.name === 'update_scene')!.run({ scene: '1', name: 'One', note: 'Nell goes', seconds: 3 } as never, { store } as never); await allTools.find((t) => t.name === 'add_scene')!.run({ name: 'Two', note: 'Nell waits', seconds: 3 } as never, { store } as never);
    await allTools.find((t) => t.name === 'add_prop')!.run({ scene: '1', kind: 'chair', x: 200 } as never, { store } as never); store.update('Goes', (d) => { d.scenes[0].layers[0].transform.x.keys = [{ frame: 0, value: 0, ease: 'linear' }, { frame: 20, value: 90, ease: 'linear' }] as never; });
    await team.makeFilm({ idea: 'Nell', seconds: 6, style: '', voices: false, art: 'offline', goOn: true, pause: false }); expect(asked.filter((q) => q !== '?')).toEqual(['Stage scene \\"Two', 'Animate scene \\"Two', 'Do the sound']);
  });
  it('mends numbers that are no JSON, and leaves words alone', () => {
    const c = { arguments: {}, argumentsError: 'Unexpected number\n\nReceived arguments:\n{"depth": 00.5, "x": -007, "y": 100, "z": 1.005, "text": "00.5 and \\"007\\""}' }; mendArguments(c);
    expect(c).toEqual({ arguments: { depth: 0.5, x: -7, y: 100, z: 1.005, text: '00.5 and "007"' } }); const bad = { arguments: {}, argumentsError: 'no\n\nReceived arguments:\n{"a":' }; mendArguments(bad); expect(bad.argumentsError).toBeDefined();
  });
  it('replaces somebody who repeats a refused call, or whom the model refuses', async () => {
    let empty = 0; const begun: string[] = []; const { team, store } = crew((c) => {
      const t = tools(c), all = text(c); if (t.includes('submit_review')) return say(call('submit_review', { approved: true, issues: [] }));
      if (all.includes('Stage scene')) { const again = all.includes('got stuck halfway'); if (last(c).role === 'user') begun.push(again ? 'again' : 'first'); if (!again) { empty++; return say(call('add_prop', {})); } return last(c).role === 'user' ? say(call('add_prop', { scene: '1', kind: 'sunset' })) : say('Done.'); }
      if (last(c).role !== 'user') return say('Done.'); if (all.includes('Write this film')) return say(call('update_scene', { scene: '1', name: 'Quay', note: 'Nell waits', seconds: 3 }));
      if (all.includes('Animate scene') && !all.includes('got stuck halfway')) { begun.push('refused'); return say('', { stopReason: 'error', errorMessage: '400: bad response status code 400' }); } return say('Done.');
    });
    await team.makeFilm({ idea: 'Nell waits', seconds: 3, style: '', voices: false, art: 'offline', pause: false });
    expect(empty).toBe(4); expect(begun).toEqual(['first', 'again', 'refused']); expect(store.project.scenes[0].layers).toHaveLength(1); expect(team.stage).toBe(5);
  });
  it('has measured faults put right before anybody reviews', async () => {
    const told: string[] = []; const { team, store } = crew((c) => {
      const t = tools(c), all = text(c); if (t.includes('submit_review')) return say(call('submit_review', { approved: true, issues: [] })); if (last(c).role !== 'user') return say('Done.');
      if (all.includes('Write this film')) return say([call('update_scene', { scene: '1', name: 'Room', note: 'Ada sits', seconds: 3 }), call('add_character', { name: 'Ada' })]);
      if (all.includes('Stage scene')) return say([call('add_prop', { scene: '1', kind: 'chair', x: 600, y: 540 }), call('place_character', { scene: '1', character: 'Ada', x: 600, action: 'sit' }), call('update_layer', { scene: '1', layer: 'Ada', y: 500 })]);
      if (all.includes('found faults')) { told.push(all); return say(call('update_layer', { scene: '1', layer: 'Ada', y: 635 })); } return say('Done.');
    });
    await team.makeFilm({ idea: 'Ada sits', seconds: 3, style: '', voices: false, art: 'offline', pause: false }); expect(told).toHaveLength(1); expect(told[0]).toMatch(/set y to 635/); expect(store.project.scenes[0].layers.find((l) => l.name === 'Ada')!.transform.y.value).toBe(635);
  });
  it('gives each fault to whoever can mend it', async () => {
    let reviews = 0; const fixes: string[][] = [];
    const { team } = crew((c) => {
      const t = tools(c), all = text(c); if (t.includes('submit_review')) return say(call('submit_review', ++reviews === 1 ? { approved: false, issues: [{ scene: '1', craft: 'picture', problem: 'The quay is thin', fix: 'Raise it' }, { scene: 'whole film', craft: 'sound', problem: 'The waves are loud', fix: 'Turn them down' }, { scene: '1', craft: 'acting', problem: 'She stands still', fix: 'Let her wave' }] } : { approved: true, issues: [] }));
      if (last(c).role !== 'user') return say('Done.'); if (all.includes('Fix these faults')) { fixes.push([/Fix these faults in ([^.]*)/.exec(all)![1], t.includes('add_sound') ? 'sound' : t.includes('direct_character') ? 'animator' : 'layout']); return say('Mended.'); }
      return all.includes('Write this film') ? say(call('update_scene', { scene: '1', name: 'Quay', note: 'Nell waits', seconds: 3 })) : say('Nothing to add.');
    });
    await team.makeFilm({ idea: 'Nell waits', seconds: 3, style: '', voices: false, art: 'offline', pause: false });
    expect(fixes.toSorted()).toEqual([['scene 1', 'animator'], ['scene 1', 'layout'], ['the film', 'sound']]); expect(reviews).toBe(2);
  });
  it('makes a data story from a script, with a motion designer', async () => {
    const seen: string[] = [];
    const { team, store } = crew((c) => {
      const t = tools(c), all = text(c); if (last(c).role !== 'user') return say('Done.');
      if (t.includes('submit_review')) return say(call('submit_review', { approved: true, issues: [] }));
      if (all.includes('Write the script')) { seen.push('script'); expect(t).not.toContain('add_template'); return say(call('update_film', { script: '1. Sales doubled. 4 s.' })); }
      if (all.includes('Choose the look')) { seen.push('look'); return say(call('set_theme', { theme: 'mint' })); }
      if (all.includes('Build this video')) { seen.push('build'); expect(all).toContain('Sales doubled'); return say(call('add_template', { template: 'chart', title: 'Sales *doubled*', data: 'Year,Sales\n2023,4\n2024,8', source: 'Example numbers' })); }
      return say('Nothing to add.');
    });
    await team.makeFilm({ kind: 'data', idea: 'Sales by year: 2023 4, 2024 8', seconds: 10, style: '', voices: false, art: 'offline', pause: false });
    expect(team.entries.filter((e) => e.kind === 'error')).toEqual([]); expect(seen).toEqual(['script', 'look', 'build']); expect(store.project.theme?.name).toBe('mint'); expect(store.project.scenes.map((s) => s.layers.map((l) => l.content.type))).toEqual([['text', 'chart']]); expect(store.past).toHaveLength(1);
  });
  it('asks before spending, and a no is final', async () => {
    const asked: string[] = []; const { team, jobs } = crew((c) => (last(c).role === 'user' ? say(call('generate_image', { prompt: 'a harbour' })) : say('Understood.')), async (a) => { asked.push(a.title); return false; }, 60, true);
    await team.ask('Paint a harbour'); expect(asked).toEqual(['Generate a picture']); expect(jobs.jobs).toHaveLength(0); expect(team.entries.find((e) => e.kind === 'tool')?.state).toBe('failed');
  });
  it('stops, even while it waits for a yes', async () => { const { team } = crew(() => say(call('generate_image', { prompt: 'x' })), () => new Promise(() => {}), 60, true); const run = team.ask('Paint'); await new Promise((r) => setTimeout(r, 50)); team.stop(); await run; expect(team.busy).toBe(false); expect(team.entries.at(-1)!.text).toMatch(/Stopped/); });
  it('pauses between stages when asked, and can end there', async () => {
    const { team } = crew((c) => (last(c).role !== 'user' ? say('Done.') : text(c).includes('Write this film') ? say(call('update_scene', { scene: '1', name: 'A', note: 'x' })) : say('ok')));
    const run = team.makeFilm({ idea: 'x', seconds: 5, style: '', voices: false, art: 'offline', pause: true }); while (!team.waiting) await new Promise((r) => setTimeout(r, 5)); expect(team.waiting.stage).toBe('Design'); team.waiting.go(false); await run; expect(team.stage).toBe(0); expect(team.busy).toBe(false);
  });
  it('is given only the tools that can do something', async () => {
    const seen: string[][] = [], look: FauxResponseFactory = (c) => { seen.push(tools(c)); return say('Hello.'); };
    await crew(look).team.ask('Hi'); await crew(look, undefined, 60, true).team.ask('Hi');
    for (const t of ['rig_picture', 'generate_image']) { expect(seen[0]).not.toContain(t); expect(seen[1]).toContain(t); } expect(seen[0]).toContain('hold_object'); expect(seen[0]).toContain('delegate');
    const all = allTools.map((t) => t.name); for (const t of [...ON_PICTURES, ...ON_GATEWAY]) expect(all).toContain(t);
  });
  it('says what went wrong when the model fails', async () => { const { team } = crew(() => say('', { stopReason: 'error', errorMessage: '401 invalid api key' })); await team.ask('Hi'); expect(team.entries.at(-1)).toMatchObject({ kind: 'error', text: expect.stringMatching(/did not accept the key/) }); });
});
