import type { Ctx } from '../types.ts';
import { GLYPHS } from './glyphs.ts';
import { readPath, strokePart } from './path.ts';

const OTHER: Record<string, string> = {
  warning: 'triangle-exclamation-point', alert: 'circle-exclamation-point', error: 'circle-x', success: 'circle-check', help: 'circle-question-mark', question: 'circle-question-mark', home: 'house', money: 'dollar-sign', idea: 'lightbulb', web: 'globe', internet: 'globe', world: 'earth', time: 'clock', person: 'user', people: 'users', team: 'users', customer: 'user',
  ai: 'sparkles', model: 'brain', robot: 'bot', agent: 'bot', api: 'webhook', cache: 'zap', fast: 'zap', bolt: 'zap', lightning: 'zap', speed: 'gauge', queue: 'layers', storage: 'hard-drive', disk: 'hard-drive', db: 'database', computer: 'monitor', desktop: 'monitor', browser: 'globe', mobile: 'smartphone', phone: 'smartphone', app: 'smartphone',
  chip: 'cpu', memory: 'memory-stick', security: 'shield-check', email: 'mail', chat: 'message-circle', message: 'message-circle', chart: 'chart-column', graph: 'chart-line', growth: 'trending-up', cart: 'shopping-cart', shop: 'store', picture: 'image', photo: 'camera', location: 'map-pin', pin: 'map-pin', gear: 'settings', cogs: 'settings', science: 'flask-conical', lab: 'flask-conical', test: 'test-tube',
  water: 'droplet', fire: 'flame', plant: 'sprout', tree: 'tree-pine', health: 'heart-pulse', medicine: 'pill', magic: 'wand-sparkles', tool: 'wrench', delivery: 'truck', container: 'container', docker: 'container', router: 'router', satellite: 'satellite', wave: 'waves-horizontal', unlock: 'lock-open', delete: 'trash', edit: 'pencil', document: 'file-text', doc: 'file-text', sync: 'refresh-cw', cursor: 'mouse-pointer-2', price: 'tag', launch: 'rocket', win: 'trophy', goal: 'target', law: 'scale', balance: 'scale', gas: 'fuel', music: 'eighth-notes', smile: 'face-slightly-smiling', happy: 'face-slightly-smiling', filter: 'funnel', bike: 'motorbike', waves: 'waves-horizontal', terminal: 'square-terminal',
};
/** The studio's own name for an icon people may call by another, or null. */
export function iconName(name: string): string | null {
  const n = name.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return Object.hasOwn(GLYPHS, n) ? n : Object.hasOwn(OTHER, n) ? OTHER[n] : null;
}
export const ICONS = Object.keys(GLYPHS);
/** Draw an icon centred on a point; `k` below 1 draws only its first part, as a pen would. */
export function drawIcon(ctx: Ctx, name: string, x: number, y: number, w: number, h: number, color: string, width = 2, k = 1) {
  const d = GLYPHS[iconName(name) ?? 'circle-question-mark'];
  ctx.save(); ctx.translate(x - w / 2, y - h / 2); ctx.scale(w / 24, h / 24); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = 'round'; strokePart(ctx, readPath(d), k); ctx.restore();
}
