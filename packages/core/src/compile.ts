import { DEFAULT_PLAIN_SCHEMAS, OUTSIDE_KEYWORDS } from './constants.ts';
import { checkSchema } from './check.ts';
import { EstypeError } from './errors.ts';
import { isObject, jsonEqual, type Path, type Schema, type SchemaObject } from './json.ts';
import { tagOf } from './keyword.ts';
import { mapChildren } from './schema-walk.ts';

/** `COMPILE_ECSON_BRANCH`: object with exactly one required property, the tag of T, and `additionalProperties: false`. */
export function ecsonBranch(type: string): SchemaObject {
  const tag = tagOf(type);
  return { type: 'object', required: [tag], properties: Object.fromEntries([[tag, true]]), additionalProperties: false };
}

/**
 * `COMPILE_PLAIN_BRANCH`: `allOf` of the plain schema (declared or default)
 * and the exclusion schema `{ "not": E }`, E being the ECSON branch, so the
 * two branches of the `oneOf` never overlap.
 */
export function plainBranch(type: string, plain: Schema): SchemaObject {
  return { allOf: [plain, { not: ecsonBranch(type) }] };
}

/**
 * `COMPILE_DETECT`: true when a subschema with `estype` T is compiled, by
 * the definition of the rule: a `oneOf` of exactly two subschemas, the first
 * equal to the ECSON branch of T and the second an `allOf` of a schema and
 * `{ "not": <ECSON branch of T> }`, and no keyword other than `oneOf` and
 * those of `COMPILE_OUTSIDE_KEYWORDS`. Any other `oneOf` is declared.
 */
export function isCompiledEstype(node: SchemaObject): boolean {
  const type = node.estype;
  const oneOf = node.oneOf;
  if (typeof type !== 'string' || !Array.isArray(oneOf) || oneOf.length !== 2) return false;
  if (!jsonEqual(oneOf[0], ecsonBranch(type))) return false;
  const plain = oneOf[1];
  if (!isObject(plain) || Object.keys(plain).length !== 1 || !Array.isArray(plain.allOf) || plain.allOf.length !== 2) return false;
  const [declared, exclusion] = plain.allOf as unknown[];
  if (typeof declared !== 'boolean' && !isObject(declared)) return false;
  if (!jsonEqual(exclusion, { not: ecsonBranch(type) })) return false;
  return Object.keys(node).every((k) => k === 'oneOf' || OUTSIDE_KEYWORDS.includes(k));
}

/**
 * Compiles a schema (spec section 2): every subschema with `estype` becomes a
 * standard JSON Schema 2020-12 subschema that accepts the ECSON form and the
 * declared plain JSON form. Returns a new schema; the input is never changed.
 * Compiling a compiled schema returns an equal schema (`COMPILE_IDEMPOTENT`).
 *
 * Throws an `EstypeError` (`ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`,
 * `ESTYPE_SUBSCHEMA`, `ESTYPE_CONFLICT`: `COMPILE_INVALID_ESTYPE`;
 * `COMPILE_NO_DEFAULT`, `SCHEMA_INVALID`) whose `path` is the path of the
 * subschema.
 */
export function compile(schema: Schema): Schema {
  checkSchema(schema);
  return compileNode(schema, []);
}

function compileNode(node: Schema, path: Path): Schema {
  if (!isObject(node)) return node;
  const compiled = mapChildren(node, (child, segments) => compileNode(child, [...path, ...segments]), path);
  if (!Object.hasOwn(compiled, 'estype') || isCompiledEstype(compiled)) return compiled;
  const type = compiled.estype as string;
  const outside: [string, unknown][] = [];
  const declared: [string, unknown][] = [];
  for (const entry of Object.entries(compiled)) (OUTSIDE_KEYWORDS.includes(entry[0]) ? outside : declared).push(entry);
  let plain: Schema;
  if (declared.length > 0) plain = Object.fromEntries(declared);
  else if (Object.hasOwn(DEFAULT_PLAIN_SCHEMAS, type)) plain = JSON.parse(JSON.stringify(DEFAULT_PLAIN_SCHEMAS[type])) as SchemaObject;
  else {
    throw new EstypeError('COMPILE_NO_DEFAULT', `estype ${JSON.stringify(type)} has no default plain schema: declare the plain JSON form next to estype`, { path });
  }
  return Object.fromEntries([...outside, ['oneOf', [ecsonBranch(type), plainBranch(type, plain)]]]);
}
