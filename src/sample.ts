import json from '../examples/the-last-lamp.json' with { type: 'json' };
import { sanitize } from './engine/sanitize.ts';
import { uid } from './engine/defaults.ts';
import type { Project } from './engine/types.ts';

/** A fresh copy of the sample film, so that taking it apart never touches another copy. */
export const sampleFilm = (): Project => ({ ...sanitize(json), id: uid('prj') });
