import { ES_TYPES, EXCLUDED_TYPES } from './constants.ts';
import { EstypeError } from './errors.ts';
import type { Path } from './json.ts';

// Namespaced application type, by the tag grammar of ECSON (`TAG_GRAMMAR`,
// section 6) without the leading "$": two or more non-empty segments separated
// by ".", the first not starting with "$".
const NAMESPACED = /^[^$.][^.]*(?:\.[^.]+)+$/;

/**
 * `ESTYPE_KEYWORD` and `ESTYPE_EXCLUDED`: throws an `EstypeError` when `value`
 * is not a valid value of the `estype` keyword. `path` is the path of the
 * subschema, for the error.
 */
export function checkEstype(value: unknown, path: Path = []): asserts value is string {
  if (typeof value !== 'string') {
    throw new EstypeError('ESTYPE_KEYWORD', `estype must be a string, got ${value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value}`, { path });
  }
  if (EXCLUDED_TYPES.includes(value)) {
    throw new EstypeError('ESTYPE_EXCLUDED', `estype must not be ${JSON.stringify(value)}: it is not a type of values a field holds`, { path });
  }
  if (ES_TYPES.includes(value) || NAMESPACED.test(value)) return;
  const hint = value.startsWith('$') ? ' (write the type without the leading "$")' : value.includes('.') ? '' : ' (application types need a namespace, such as "acme.money")';
  throw new EstypeError('ESTYPE_KEYWORD', `estype ${JSON.stringify(value)} names no ES type${hint}`, { path });
}

/** True when `value` is a valid value of the `estype` keyword. */
export function isEstype(value: unknown): value is string {
  try {
    checkEstype(value);
    return true;
  } catch {
    return false;
  }
}

/** True for application types (with a namespace), which have no default plain schema. */
export const isApplicationType = (type: string): boolean => !ES_TYPES.includes(type) && NAMESPACED.test(type);

/** ECSON tag of an ES type: the type with a leading `$`. */
export const tagOf = (type: string): string => `$${type}`;
