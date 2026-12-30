import type { Asset, Project, Rights } from '../engine/types.ts';
import { csv, esc, sheet, table } from './papers.ts';

/** What a client allows machines to make for this film. It is kept to before anything is made, and not only written down after. */
export interface MachineRules { /** Kinds that may not be generated at all. */ never: MadeKind[]; /** Models that may be used; none named means any. */ models: string[]; /** Who allowed it, and where that is written. */ allowed?: string }
export const MADE_KINDS = ['picture', 'video', 'voice', 'music', 'writing'] as const;
export type MadeKind = (typeof MADE_KINDS)[number];
/** Work that language models did on the film, in the studio itself. */
export interface Hand { model: string; did: string; first: string; last: string; times: number }

export interface Holding { asset: Asset; kind: string; how: 'generated' | 'imported' | 'recorded' | 'made here'; where: string[]; /** What somebody has to see to before the film goes out. */ open: string[] }

const made = (a: Asset) => a.provenance.origin === 'gateway' || (!!a.provenance.model && a.provenance.origin !== 'recorded');
const KIND: Record<Asset['kind'], string> = { image: 'Picture', audio: 'Sound', video: 'Video', font: 'Letters', model: 'Character' };
/** Every piece of material that can be seen or heard in the film, where, and what is still open about it. Material that nothing shows is left out unless `all` is set. */
export function holdings(p: Project, all = false, today = new Date().toISOString().slice(0, 10)): Holding[] {
  const film = p.framing?.master ?? p, places = new Map<string, Set<string>>(), ids = new Set(film.assets.map((a) => a.id)), note = (o: unknown, where: string) => { for (const m of JSON.stringify(o ?? null).matchAll(/"(?:font-)?([\w-]{3,64})"/g)) if (ids.has(m[1])) { let s = places.get(m[1]); if (!s) places.set(m[1], (s = new Set())); s.add(where); } };
  film.scenes.forEach((s, i) => note(s.layers, `scene ${i + 1}`)); for (const c of film.audio) { const i = film.scenes.findIndex((s) => s.id === c.sceneId); note(c.source, i < 0 ? 'whole film' : `scene ${i + 1}`); } for (const c of film.characters) note(c.drawn, c.name); for (const s of film.sets ?? []) note(s, s.name || 'a set of drawings'); note(film.things, 'things'); for (const t of film.tongues ?? []) note(t.lines, t.code); note(film.brand, 'the brand'); note(film.theme, 'the theme');
  const voices = new Set(film.audio.filter((c) => c.track === 'dialogue' && c.source.type === 'asset').map((c) => (c.source as { assetId: string }).assetId)); for (const t of film.tongues ?? []) for (const l of Object.values(t.lines)) if (l.assetId) voices.add(l.assetId);
  return film.assets.filter((a) => all || places.has(a.id)).map((a) => {
    const r = a.rights ?? {}, how = made(a) ? 'generated' : a.provenance.origin === 'imported' ? 'imported' : a.provenance.origin === 'recorded' ? 'recorded' : 'made here', voice = voices.has(a.id), open: string[] = [];
    if (how === 'imported' && !r.owner && !r.licence) open.push('Whose it is and how it may be used is not written down'); if (how === 'generated' && !a.provenance.model) open.push('Which model made it is not known'); if (r.until && r.until < today) open.push(`It could be used until ${r.until}`); if (r.person && !r.consent) open.push(`${r.person}’s consent is not written down`); if (how === 'recorded' && voice && !r.person) open.push('Who speaks is not written down');
    return { asset: a, kind: voice ? 'Voice' : KIND[a.kind], how, where: [...(places.get(a.id) ?? [])], open };
  });
}
/** What machines had a hand in, and what the law and streaming services want said about it. */
export function machineShare(p: Project) {
  const film = p.framing?.master ?? p, list = holdings(film).filter((h) => h.how === 'generated'), count = (kind: string) => list.filter((h) => h.kind === kind).length, models = [...new Set([...list.map((h) => h.asset.provenance.model).filter((m): m is string => !!m), ...(film.hands ?? []).map((h) => h.model)])], cost = list.reduce((n, h) => n + (h.asset.provenance.costUsd ?? 0), 0), parts = ([['pictures', count('Picture')], ['voices', count('Voice')], ['videos', count('Video')], ['music and sounds', count('Sound')]] as [string, number][]).filter(([, n]) => n);
  const wrote = (film.hands?.length ?? 0) > 0, any = parts.length > 0 || wrote;
  return { any, parts, models, cost, wrote,
    /** For the end credits. */
    credit: !any ? 'No generative AI was used in making this film.' : `${[parts.length ? `${sentence(parts.map(([k]) => k))} in this film ${parts.length === 1 && parts[0][0] === 'music and sounds' ? 'was' : 'were'} made with the help of generative AI` : '', wrote ? `${parts.length ? 'parts of its script and direction' : 'Parts of the script and direction of this film were made with the help of generative AI'}` : ''].filter(Boolean).join(', and so were ')}.`.replace(/^./, (c) => c.toUpperCase()),
    /** The term of the IPTC that search engines, platforms and the EU's guidance read. */
    source: parts.length ? 'compositeWithTrainedAlgorithmicMedia' : 'digitalCreation' };
}
const sentence = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

/** A plain mark inside the file that says how it was made (XMP, IPTC Digital Source Type), as a box that every MP4 and MOV may carry. */
export function markFor(p: Project): Uint8Array<ArrayBuffer> {
  const m = machineShare(p), x = (s: string) => esc(s), packet = `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmp:CreatorTool="2D Animation Studio"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${x(p.name)}</rdf:li></rdf:Alt></dc:title><dc:description><rdf:Alt><rdf:li xml:lang="x-default">${x(m.credit)}</rdf:li></rdf:Alt></dc:description><Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/${m.source}</Iptc4xmpExt:DigitalSourceType>${m.models.length ? `<Iptc4xmpExt:AISystemUsed>${x(m.models.join(', '))}</Iptc4xmpExt:AISystemUsed>` : ''}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  const body = new TextEncoder().encode(packet), out = new Uint8Array(24 + body.length); new DataView(out.buffer).setUint32(0, out.length); out.set([0x75, 0x75, 0x69, 0x64, 0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8, 0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac], 4); out.set(body, 24); return out;
}

const HOW = { generated: 'Generated', imported: 'Brought in', recorded: 'Recorded', 'made here': 'Made in the studio' };
export function rightsTable(p: Project): string {
  return csv([['Name', 'Kind', 'How it came', 'Model', 'Asked for', 'Cost, USD', 'Seen or heard in', 'Owner', 'Licence', 'Until', 'Person', 'Consent', 'Still open', 'Made on', 'Task'], ...holdings(p).map(({ asset: a, kind, how, where, open }) => [a.name, kind, HOW[how], a.provenance.model ?? '', a.provenance.prompt ?? '', a.provenance.costUsd ?? '', where.join('; '), a.rights?.owner ?? '', a.rights?.licence ?? '', a.rights?.until ?? '', a.rights?.person ?? '', a.rights?.consent ?? '', open.join('; '), a.createdAt.slice(0, 10), a.provenance.taskId ?? ''])]);
}
export function rightsPage(p: Project): string {
  const m = machineShare(p), all = holdings(p), open = all.filter((h) => h.open.length), r = p.machines;
  return sheet(`${p.name}: rights and use of AI`, `<p>${esc(m.credit)}</p>${open.length ? `<p class="no">${open.length} of ${all.length} pieces have something open.</p>` : `<p class="yes">Nothing is open about the ${all.length} pieces of material.</p>`}
<h2>What machines made</h2>${table([], [...m.parts.map(([k, n]) => [esc(k[0].toUpperCase() + k.slice(1)), String(n)]), ['Models', esc(m.models.join(', ') || 'None')], ...((p.framing?.master ?? p).hands ?? []).map((h) => [esc(h.model), esc(`${h.did}, ${h.times} time${h.times > 1 ? 's' : ''}, ${h.first.slice(0, 10)} to ${h.last.slice(0, 10)}`)]), ['Cost', `$${m.cost.toFixed(2)}`]])}
${r ? `<h2>What was agreed</h2>${table([], [['Never made by machine', esc(r.never.join(', ') || 'Nothing')], ['Models allowed', esc(r.models.join(', ') || 'Any')], ['Agreed by', esc(r.allowed || 'Not written down')]])}` : ''}
<h2>Every piece</h2>${table(['Name', 'Kind', 'How it came', 'Rights', 'Open'], all.map(({ asset: a, kind, how, where, open: o }) => [`${esc(a.name)}<br><span class="dim">${esc(where.join(', '))}</span>`, kind, `${HOW[how]}${a.provenance.model ? ` with ${esc(a.provenance.model)}` : ''}${a.provenance.prompt ? `<br><span class="dim">${esc(a.provenance.prompt.slice(0, 160))}</span>` : ''}`, esc([a.rights?.owner, a.rights?.licence, a.rights?.until && `until ${a.rights.until}`, a.rights?.person && `${a.rights.person}, ${a.rights.consent ? `consent: ${a.rights.consent}` : 'no consent noted'}`].filter(Boolean).join('; ')), o.length ? `<span class="no">${esc(o.join('. '))}</span>` : '']))}
<p class="dim">The film’s files carry the same statement in a form that programs read (IPTC Digital Source Type: ${m.source}). They hold no signed content credentials: those need a signing certificate of the studio that delivers.</p>`);
}
/** May this be made, by this model? Answers with why not. */
export function forbidden(p: Project, kind: MadeKind, model?: string): string | null {
  const r = p.machines; if (!r) return null; if (r.never.includes(kind)) return `This film may not hold ${{ picture: 'pictures', video: 'video', voice: 'voices', music: 'music', writing: 'writing' }[kind]} made by a machine${r.allowed ? ` (${r.allowed})` : ''}. The person can change that under Production, then Rights.`;
  // The names of models are about what they make; the crew's own language model is only kept out by "no writing".
  if (kind === 'writing') return null;
  if (r.models.length && model && !r.models.some((m) => m.toLowerCase() === model.toLowerCase())) return `This film may only use ${r.models.join(', ')}, and not ${model}.`; if (r.models.length && !model) return `This film may only use ${r.models.join(', ')}: name one of them as the model.`; return null;
}
/** Note down that a language model worked on the film. */
export function noteHand(d: Project, model: string, did: string, at = new Date().toISOString()) { const list = (d.hands ??= []), h = list.find((x) => x.model === model && x.did === did); if (h) { h.last = at; h.times++; } else list.push({ model, did, first: at, last: at, times: 1 }); }
export const setRights = (d: Project, id: string, r: Partial<Rights>) => { const a = d.assets.find((x) => x.id === id); if (!a) return; const next = { ...a.rights, ...r } as Record<string, string | undefined>; for (const k of Object.keys(next)) if (!next[k]?.trim()) delete next[k]; if (Object.keys(next).length) a.rights = next as Rights; else delete a.rights; };
