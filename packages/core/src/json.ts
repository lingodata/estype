/** A JSON value. */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/** A JSON Schema object (a subschema that is not a boolean). */
export type SchemaObject = { [keyword: string]: unknown };

/** A JSON Schema: an object or a boolean. */
export type Schema = SchemaObject | boolean;

/** Path from the root: object keys and array indexes. */
export type Path = ReadonlyArray<string | number>;

/** True for a plain JSON object (not an array, not null). */
export const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** JSON equality: arrays in order, objects regardless of member order. */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => jsonEqual(x, bb[i]));
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && jsonEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Escapes one JSON Pointer reference token (RFC 6901). */
export const escapePointer = (token: string | number): string => String(token).replaceAll('~', '~0').replaceAll('/', '~1');

/** JSON Pointer (RFC 6901) of a path. */
export const toPointer = (path: Path): string => path.map((t) => `/${escapePointer(t)}`).join('');
