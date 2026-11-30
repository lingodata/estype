// Positions of subschemas in a schema (JSON Schema 2020-12, plus the draft 7
// forms `definitions`, `dependencies`, array `items` and `additionalItems`).
// Only these positions hold subschemas: `const`, `enum`, `default`,
// `examples` and unknown keywords hold data and are never walked.
import { EstypeError } from './errors.ts';
import { isObject, type Path, type Schema, type SchemaObject } from './json.ts';

/** Keywords whose value is one subschema. */
export const SINGLE_KEYWORDS: readonly string[] = [
  'additionalProperties',
  'propertyNames',
  'contains',
  'if',
  'then',
  'else',
  'not',
  'unevaluatedItems',
  'unevaluatedProperties',
  'contentSchema',
  'additionalItems',
];

/** Keywords whose value is an array of subschemas. */
export const ARRAY_KEYWORDS: readonly string[] = ['prefixItems', 'allOf', 'anyOf', 'oneOf'];

/** Keywords whose value is an object of subschemas. */
export const MAP_KEYWORDS: readonly string[] = ['$defs', 'definitions', 'properties', 'patternProperties', 'dependentSchemas', 'dependencies'];

/** A subschema found in a schema object, with the path segments from that object. */
export interface Child {
  readonly schema: unknown;
  readonly segments: readonly (string | number)[];
}

/** True for a value that may stand where a subschema is expected. */
export const isSchema = (value: unknown): value is Schema => typeof value === 'boolean' || isObject(value);

/** Direct subschemas of a schema object, in keyword order. */
export function children(node: SchemaObject): Child[] {
  const out: Child[] = [];
  for (const [keyword, value] of Object.entries(node)) {
    if (SINGLE_KEYWORDS.includes(keyword)) out.push({ schema: value, segments: [keyword] });
    else if (keyword === 'items') {
      if (Array.isArray(value)) value.forEach((s, i) => out.push({ schema: s, segments: [keyword, i] }));
      else out.push({ schema: value, segments: [keyword] });
    } else if (ARRAY_KEYWORDS.includes(keyword)) {
      if (Array.isArray(value)) value.forEach((s, i) => out.push({ schema: s, segments: [keyword, i] }));
    } else if (MAP_KEYWORDS.includes(keyword) && isObject(value)) {
      for (const [name, s] of Object.entries(value)) {
        // dependencies (draft 7): an array is a list of property names, not a subschema
        if (keyword === 'dependencies' && Array.isArray(s)) continue;
        out.push({ schema: s, segments: [keyword, name] });
      }
    }
  }
  return out;
}

/** Throws `SCHEMA_INVALID` unless `value` is a schema object or a boolean. */
export function assertSchema(value: unknown, path: Path): asserts value is Schema {
  if (!isSchema(value)) throw new EstypeError('SCHEMA_INVALID', `a schema must be an object or a boolean`, { path });
}

/**
 * Copy of a schema object whose direct subschemas are replaced by `fn`.
 * Keys are created as own data properties (a `__proto__` key stays a key).
 */
export function mapChildren(node: SchemaObject, fn: (schema: Schema, segments: readonly (string | number)[]) => Schema, path: Path): SchemaObject {
  const map = (value: unknown, segments: (string | number)[]): Schema => {
    assertSchema(value, [...path, ...segments]);
    return fn(value, segments);
  };
  return Object.fromEntries(
    Object.entries(node).map(([keyword, value]) => {
      if (SINGLE_KEYWORDS.includes(keyword)) return [keyword, map(value, [keyword])];
      if (keyword === 'items') return [keyword, Array.isArray(value) ? value.map((s, i) => map(s, [keyword, i])) : map(value, [keyword])];
      if (ARRAY_KEYWORDS.includes(keyword) && Array.isArray(value)) return [keyword, value.map((s, i) => map(s, [keyword, i]))];
      if (MAP_KEYWORDS.includes(keyword) && isObject(value)) {
        return [
          keyword,
          Object.fromEntries(Object.entries(value).map(([name, s]) => [name, keyword === 'dependencies' && Array.isArray(s) ? s : map(s, [keyword, name])])),
        ];
      }
      return [keyword, value];
    }),
  );
}
