import { useMemo, useState } from 'preact/hooks';
import { leaves } from '../psd/read.ts';
import { pieces } from '../psd/sheets.ts';
import { Button, Dialog, Select, useStudio } from './common.tsx';

/** How the layers of a Photoshop file come into the film. Asked once: the next version of the file goes where this one went. */
export function LayersDialog({ onClose }: { onClose: () => void }) {
  const s = useStudio(), x = s.layered, close = () => { s.layered = null; onClose(); }, grouped = !!x?.doc.nodes.some((n) => n.children), [how, setHow] = useState<'layers' | 'groups'>('layers'), [into, setInto] = useState<'new' | 'here'>(s.scene.layers.length ? 'new' : 'here'), [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  const got = useMemo(() => (x ? pieces(x.doc, how) : { pieces: [], odd: [] }), [x, how]); if (!x) return null;
  const go = async () => { setBusy(true); setWhy(''); try { await s.bringLayers(x.doc, x.file, { how, into: into === 'here' ? s.scene.id : null }); close(); } catch (e) { setWhy(e instanceof Error ? e.message : 'The layers could not be brought in.'); setBusy(false); } };
  return <Dialog title={x.file} onClose={close} footer={<Button kind="primary" disabled={busy || !got.pieces.length} onClick={() => void go()}>{busy ? 'Bringing them in' : `Bring in ${got.pieces.length} ${got.pieces.length === 1 ? 'layer' : 'layers'}`}</Button>}>
    <p class="hint">{x.doc.width} × {x.doc.height} dots, {leaves(x.doc.nodes).length} layers. {Math.abs(x.doc.width / x.doc.height - s.project.width / s.project.height) > 0.01 ? 'It has another shape than the film, so all of it is fitted into the picture.' : ''}</p>
    <div class="two">{grouped && <Select label="Groups" value={how} options={{ layers: 'Every layer by itself', groups: 'Every group as one piece' }} onChange={setHow} />}<Select label="Where" value={into} options={{ new: 'A new scene', here: `This scene, ${s.scene.name}` }} onChange={setInto} /></div>
    <ul class="plain">{[...got.pieces].reverse().slice(0, 60).map((q) => <li key={q.path}>{q.path}{q.visible ? '' : ', hidden'}</li>)}{got.pieces.length > 60 && <li>and {got.pieces.length - 60} more</li>}</ul>
    {got.odd.length > 0 && <div class="verdict issue"><b>Not everything can be shown here</b>{got.odd.slice(0, 8).map((w) => <span class="hint" key={w}>{w}.</span>)}{got.odd.length > 8 && <span class="hint">And {got.odd.length - 8} more.</span>}</div>}
    <p class="hint">When the artist saves the file again, bring it in once more: only what changed is taken over, and everything you animated stays.</p>
    {why && <p class="hint bad" role="alert">{why}</p>}
  </Dialog>;
}
