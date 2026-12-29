/** The subset of JSON Schema the tools use, with a checker, so every caller gets the same clear errors. */
export interface Schema {
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  description?: string;
  enum?: readonly string[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  maxLength?: number;
  pattern?: string;
  additionalProperties?: boolean;
  anyOf?: Schema[];
}

/** A hex colour, a colour of the film's theme, or nothing at all for "none". */
const COLOR = '^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})|@(bg|surface|text|muted|accent2?|c[1-8]|pot_[A-Za-z0-9_-]{1,40}))?$';

export function validate(schema: Schema, value: unknown, path = ''): string | null {
  const where = path || 'arguments';
  if (schema.anyOf) return schema.anyOf.some((s) => validate(s, value, path) === null) ? null : `${where} has the wrong form: ${schema.description ?? 'see the tool description'}`;
  switch (schema.type) {
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return `${where} must be an object`;
      const o = value as Record<string, unknown>;
      for (const key of schema.required ?? []) if (o[key] === undefined || o[key] === null) return `${where} needs "${key}"`;
      for (const [key, v] of Object.entries(o)) {
        const child = schema.properties && Object.hasOwn(schema.properties, key) ? schema.properties[key] : undefined;
        if (!child) return `${where} does not take "${key}". It takes: ${Object.keys(schema.properties ?? {}).join(', ') || 'nothing'}`;
        if (v === undefined || v === null) continue;
        const bad = validate(child, v, path ? `${path}.${key}` : key);
        if (bad) return bad;
      }
      return null;
    }
    case 'array': {
      if (!Array.isArray(value)) return `${where} must be a list`;
      if (value.length < (schema.minItems ?? 0)) return `${where} needs at least ${schema.minItems} item(s)`;
      if (value.length > (schema.maxItems ?? Infinity)) return `${where} takes at most ${schema.maxItems} items`;
      for (let i = 0; schema.items && i < value.length; i++) { const bad = validate(schema.items, value[i], `${path}[${i}]`); if (bad) return bad; }
      return null;
    }
    case 'string':
      if (typeof value !== 'string') return `${where} must be text`;
      if (schema.enum && !schema.enum.includes(value)) return `${where} must be one of: ${schema.enum.join(', ')}`;
      if (schema.pattern && !new RegExp(schema.pattern).test(value)) return schema.pattern === COLOR ? `${where} must be a colour such as #ffb703 or @accent, not "${value.slice(0, 40)}"` : `${where} has the wrong form`;
      return value.length > (schema.maxLength ?? 200000) ? `${where} is too long` : null;
    case 'number': case 'integer':
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${where} must be a number`;
      if (schema.type === 'integer' && !Number.isInteger(value)) return `${where} must be a whole number`;
      if (value < (schema.minimum ?? -Infinity)) return `${where} must be at least ${schema.minimum}`;
      return value > (schema.maximum ?? Infinity) ? `${where} must be at most ${schema.maximum}` : null;
    case 'boolean': return typeof value === 'boolean' ? null : `${where} must be true or false`;
    default: return null;
  }
}

const with_ = <T extends Schema>(s: T, description?: string): T => (description ? { ...s, description } : s);
export const S = {
  color: (description?: string): Schema => with_({ type: 'string', pattern: COLOR }, description ?? 'Colour, #rrggbb, or from the theme: @accent, @text'),
  str: (description?: string): Schema => with_({ type: 'string' }, description),
  num: (description?: string, minimum?: number, maximum?: number): Schema => with_({ type: 'number', ...(minimum !== undefined && { minimum }), ...(maximum !== undefined && { maximum }) }, description),
  int: (description?: string, minimum?: number, maximum?: number): Schema => with_({ type: 'integer', ...(minimum !== undefined && { minimum }), ...(maximum !== undefined && { maximum }) }, description),
  bool: (description?: string): Schema => with_({ type: 'boolean' }, description),
  /** A name, id or number: models send any of the three. */
  ref: (description?: string): Schema => with_({ anyOf: [{ type: 'string' }, { type: 'integer' }] }, description),
  one: (options: readonly string[], description?: string): Schema => with_({ type: 'string', enum: options }, description),
  list: (items: Schema, description?: string, minItems?: number): Schema => with_({ type: 'array', items, ...(minItems && { minItems }) }, description),
  obj: (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => with_({ type: 'object', properties, required, additionalProperties: false }, description),
};
