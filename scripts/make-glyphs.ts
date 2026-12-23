/** Picks the icons the studio ships from Lucide (ISC licence). Run once: node scripts/make-glyphs.ts <folder of an unpacked lucide package> */
import { readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const from = process.argv[2], LIST = `activity alarm-clock archive arrow-down arrow-left arrow-right arrow-up atom award badge-check banknote battery-charging bell motorbike binary bluetooth book-open bookmark bot box boxes brain briefcase brush bug building bus calculator calendar camera car chart-column chart-line chart-pie check circle-exclamation-point circle-check circle-question-mark circle-play circle-x clipboard-check clock cloud cloud-rain cloud-upload code code-xml coffee cog compass container cookie copy cpu credit-card crown database dna dollar-sign door-open download droplet earth ellipsis external-link eye eye-off factory file file-text film funnel fingerprint-pattern flag flame flask-conical folder folder-open fuel gamepad-2 gauge gem gift git-branch git-merge globe graduation-cap grid-3x3 hammer hand handshake hard-drive hash headphones heart heart-pulse hexagon hospital hourglass house image inbox infinity info key keyboard landmark languages laptop layers layout-dashboard leaf library lightbulb link list list-checks loader-circle lock lock-open log-in log-out mail map map-pin megaphone memory-stick menu message-circle message-square mic microscope minus monitor moon mountain mouse-pointer-2 eighth-notes navigation network newspaper package package-check paintbrush palette paperclip pause pen-tool pencil percent phone pill plane play plug plus pointer power printer puzzle qr-code quote radar radio radio-tower receipt recycle refresh-cw repeat rocket router ruler satellite save scale scan school scissors search send server settings share-2 shield shield-check ship shopping-bag shopping-cart shuffle sigma signal sliders-horizontal smartphone face-slightly-smiling snowflake sparkles speaker split sprout square square-terminal star stethoscope store sun syringe tablet tag target telescope terminal test-tube thermometer thumbs-up ticket timer toggle-right train-front trash tree-pine trending-down trending-up triangle-exclamation-point trophy truck tv umbrella upload user user-check user-plus users utensils video volume-2 wallet wand-sparkles watch waves-horizontal waypoints webhook wifi wind workflow wrench x zap zoom-in`.split(/\s+/);
const have = new Set(readdirSync(`${from}/dist/esm/icons`)), n = (v: unknown) => Number(v ?? 0), out: Record<string, string> = {}, lost: string[] = [];
const outline = ([tag, a]: [string, Record<string, string>]): string => {
  // Joined to others, an outline must not start from where the last one ended.
  if (tag === 'path') return a.d.trim().replace(/^m\s*(-?[\d.]+)[\s,]*(-?(?:\d+\.?\d*|\.\d+))\s*,?(?=(.?))/, (_, x, y, next) => `M${x} ${y}${/[\d.\s-]/.test(next) && next ? 'l' : ''}`);
  if (tag === 'line') return `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`;
  if (tag === 'polyline' || tag === 'polygon') return `M${a.points.trim().replace(/\s+/g, ' ')}${tag === 'polygon' ? 'Z' : ''}`;
  if (tag === 'circle' || tag === 'ellipse') { const rx = n(a.rx ?? a.r), ry = n(a.ry ?? a.r), x = n(a.cx), y = n(a.cy); return `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`; }
  if (tag === 'rect') { const x = n(a.x), y = n(a.y), w = n(a.width), h = n(a.height), r = Math.min(n(a.rx ?? a.ry), w / 2, h / 2); return `M${x + r} ${y}h${w - 2 * r}${r ? `a${r} ${r} 0 0 1 ${r} ${r}` : ''}v${h - 2 * r}${r ? `a${r} ${r} 0 0 1 ${-r} ${r}` : ''}h${-(w - 2 * r)}${r ? `a${r} ${r} 0 0 1 ${-r} ${-r}` : ''}v${-(h - 2 * r)}${r ? `a${r} ${r} 0 0 1 ${r} ${-r}` : ''}Z`; }
  throw new Error(`No outline for <${tag}>`);
};
for (const name of LIST) {
  if (!have.has(`${name}.mjs`)) { lost.push(name); continue; }
  const icon = (await import(pathToFileURL(`${from}/dist/esm/icons/${name}.mjs`).href)).default as [string, Record<string, string>][];
  out[name] = icon.map(outline).join('');
}
if (lost.length) console.log('Not in this version:', lost.join(', '));
writeFileSync('src/engine/motion/glyphs.ts', `/** Icon outlines from Lucide 1.95 (ISC licence; some come from Feather, MIT). See THIRD-PARTY.md. Made by scripts/make-glyphs.ts. */\nexport const GLYPHS: Record<string, string> = ${JSON.stringify(out, null, 2).replace(/"([a-z]+)":/g, '$1:').replaceAll('"', "'")};\n`);
console.log(Object.keys(out).length, 'icons');
