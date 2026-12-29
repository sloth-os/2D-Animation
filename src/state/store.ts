import { freeze, produce, type Draft } from 'immer';
import { newProject } from '../engine/defaults.ts';
import type { Project } from '../engine/types.ts';

interface Step { project: Project; label: string; merge?: string; at: number }
const LIMIT = 200;

/**
 * The one place the film changes. Every change makes a new immutable document, so undo is a list of documents,
 * and the editor, the agents and MCP all share it.
 */
export class Store {
  project: Project;
  past: Step[] = [];
  future: Step[] = [];
  /** Rises with every change; cheap to compare. */
  version = 0;
  /** Why the film may only be looked at now. Changes are then turned away, and `refused` hears of it. */
  locked: string | null = null;
  refused: ((why: string) => void) | null = null;
  private listeners = new Set<() => void>();
  private group: { base: Project; label: string; version: number } | null = null;

  constructor(project: Project = newProject()) { this.project = freeze(project, true); }

  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { this.version++; for (const fn of [...this.listeners]) fn(); }

  /** Change the film. Changes with the same `merge` key within a second and a half undo together (a drag). */
  update(label: string, fn: (draft: Draft<Project>) => void, merge?: string) {
    if (this.locked) { this.refused?.(this.locked); return; }
    const next = produce(this.project, (d) => { fn(d); });
    if (next === this.project) return;
    const last = this.past[this.past.length - 1], now = Date.now();
    if (!this.group) {
      if (merge && last?.merge === merge && now - last.at < 1500 && !this.future.length) last.at = now;
      else { this.past.push({ project: this.project, label, merge, at: now }); if (this.past.length > LIMIT) this.past.shift(); }
    }
    this.future = [];
    this.project = next;
    this.emit();
  }
  /** Make everything until `end` one undo step: an agent's whole run. */
  begin(label: string) { this.group ??= { base: this.project, label, version: this.version }; }
  end() {
    const g = this.group; this.group = null;
    if (g && g.base !== this.project) this.past.push({ project: g.base, label: g.label, at: Date.now() });
    this.emit();
  }
  /** Drop everything since `begin`. */
  cancel() {
    const g = this.group; this.group = null;
    if (g && g.base !== this.project) { this.project = g.base; this.emit(); }
  }
  get grouping() { return this.group !== null; }

  undo(): string | null {
    if (this.group || this.locked) return null;
    const step = this.past.pop();
    if (!step) return null;
    this.future.push({ project: this.project, label: step.label, at: Date.now() });
    this.project = step.project; this.emit();
    return step.label;
  }
  redo(): string | null {
    const step = this.group || this.locked ? undefined : this.future.pop();
    if (!step) return null;
    this.past.push({ project: this.project, label: step.label, at: Date.now() });
    this.project = step.project; this.emit();
    return step.label;
  }
  /** Take over what came from outside, such as a colleague's note, without a step to undo. */
  absorb(fn: (draft: Draft<Project>) => void) { const next = produce(this.project, (d) => { fn(d); }); if (next === this.project) return; this.project = next; this.emit(); }
  load(project: Project) {
    this.group = null; this.past = []; this.future = [];
    this.project = freeze(project, true); this.emit();
  }
}
