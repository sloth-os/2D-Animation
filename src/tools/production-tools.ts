import { deliver } from '../deliver/deliver.ts';
import { destination, DESTINATIONS, type DestinationId } from '../deliver/destinations.ts';
import { fail, json, tool, type Tool } from './film-tools.ts';
import { S } from './schema.ts';

const TO = S.one(Object.keys(DESTINATIONS), `Who gets it: ${Object.entries(DESTINATIONS).map(([k, d]) => `${k} (${d.about})`).join('; ')}`);

/** What stands around a film in a studio: who it is for, and what leaves the house. */
export const productionTools: Tool[] = [
  tool({
    name: 'set_job', title: 'Name the job', description: 'Say who the film is for, its production number, which version it is, and the language it is spoken in. They stand on the slate and in the names of delivered files. Leave out what does not change; an empty text takes it away.',
    parameters: S.obj({ client: S.str(), code: S.str('Production number'), version: S.str('Such as v2'), language: S.str('Such as en, de or pt-BR') }),
    run: (a, { store }) => {
      if (a.language && !/^[a-z]{2,3}(-[a-z\d]{2,8})*$/i.test(a.language)) fail('Give the language as a short code, such as en or pt-BR.');
      store.update('Name the job', (d) => { const j = { ...d.job }; for (const k of ['client', 'code', 'version'] as const) if (a[k] !== undefined) { if (a[k].trim()) j[k] = a[k].trim().slice(0, 120); else delete j[k]; } if (Object.keys(j).length) d.job = j; else delete d.job; if (a.language) d.language = a.language; });
      return json({ ...store.project.job, language: store.project.language ?? 'en' });
    },
  }),
  tool({
    name: 'check_delivery', title: 'Check for a destination', readOnly: true, description: 'Measure the film against what a broadcaster, streaming service, editing room or social platform asks: loudness, peaks, pictures a second, reading speed of captions, missing voices, words left in a textless copy. Makes no files. Do it before the film is delivered, and mend what it says.',
    parameters: S.obj({ to: TO }, ['to']),
    run: async (a, h) => {
      const names: string[] = [], r = await deliver(h.store.project, { to: destination(a.to as DestinationId), without: ['cut'] }, { sound: (id) => h.sound?.(id) ?? null, put: async () => {}, picture: async () => {}, signal: h.signal });
      for (const f of r.files) names.push(f.name);
      return json({ for: r.to, length: r.timecode, look_at: r.checks.filter((c) => c.ok === false).map((c) => `${c.what}: ${c.text}`), good: r.checks.filter((c) => c.ok).map((c) => `${c.what}: ${c.text}`), files_it_makes: names });
    },
  }),
  tool({
    name: 'deliver_film', title: 'Make a delivery', description: 'Make every file a destination asks for, in a new folder: the master film, stems, captions, a textless copy, the cut, and the papers. It takes minutes for a long film. Works where the studio runs without a browser; in the browser the person starts it under Production.',
    parameters: S.obj({ to: TO, height: S.int('Height of the picture; the destination’s own if left out', 180, 4320) }, ['to']),
    run: async (a, h) => { if (!h.deliverTo) return fail('In the browser the person starts a delivery themselves: Production, then Delivery.'); const r = await h.deliverTo(a.to, a.height); return json({ folder: r.folder, look_at: r.record.checks.filter((c) => c.ok === false).map((c) => `${c.what}: ${c.text}`), files: r.record.files }); },
  }),
];
