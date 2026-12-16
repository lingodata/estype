// Oracle for the differential tests: packages/core/src/check.ts as of commit
// 45654a9, before the memoized walks; only the import paths changed.
import { DEFINITIONS_ID, ES_TYPES } from '../../src/constants.ts';
import { EstypeError } from '../../src/errors.ts';
import { isObject, type Path, type Schema } from '../../src/json.ts';
import { checkEstype } from '../../src/keyword.ts';
import { createIndex, indexDocument, resolveRef, resolveUri, type SchemaIndex } from '../../src/resolve.ts';
import { assertSchema, children } from '../../src/schema-walk.ts';

const DEFS_PREFIX = `${DEFINITIONS_ID}#/$defs/`;

/**
 * `DEFS_EQUIVALENT`: the ES type of an absolute URI that points to an entry of
 * the definitions document (`https://lingodata.dev/estype/defs/0.1#/$defs/date`),
 * or `undefined`.
 */
export function definitionType(uri: string): string | undefined {
  if (!uri.startsWith(DEFS_PREFIX)) return undefined;
  let type: string;
  try {
    type = decodeURIComponent(uri.slice(DEFS_PREFIX.length)).replaceAll('~1', '/').replaceAll('~0', '~');
  } catch {
    return undefined;
  }
  return ES_TYPES.includes(type) ? type : undefined;
}

/** True when the subschema has `estype`, or is only a `$ref` (directly or through other `$ref`-only subschemas) to the definitions document. */
function hasEstype(index: SchemaIndex, node: Schema, base: string, seen: Set<object>): boolean {
  if (!isObject(node) || seen.has(node)) return false;
  seen.add(node);
  if (Object.hasOwn(node, 'estype')) return true;
  if (typeof node.$ref !== 'string') return false;
  const absolute = resolveUri(node.$ref, base);
  if (absolute !== undefined && definitionType(absolute) !== undefined) return true;
  const target = resolveRef(index, node.$ref, base);
  return target !== undefined && hasEstype(index, target.schema, target.base, seen);
}

/**
 * `ESTYPE_CONFLICT`: adds to `types` the `estype` values of the subschemas
 * that apply to the same value as `node`: `node` itself and those reached
 * through entries of `allOf` and through `$ref`, repeatedly (not the branches
 * of `anyOf`, `oneOf` and `not`). A `$ref` to an entry of the definitions
 * document counts as its ES type (`DEFS_EQUIVALENT`). Unresolved references
 * are not followed.
 */
function sameValueTypes(index: SchemaIndex, node: Schema, base: string, seen: Set<object>, types: Set<string>): void {
  if (!isObject(node) || seen.has(node)) return;
  seen.add(node);
  const nodeBase = index.baseOf.get(node) ?? base;
  if (typeof node.estype === 'string') types.add(node.estype);
  if (Array.isArray(node.allOf)) for (const s of node.allOf as Schema[]) sameValueTypes(index, s, nodeBase, seen, types);
  if (typeof node.$ref !== 'string') return;
  const absolute = resolveUri(node.$ref, nodeBase);
  const defType = absolute === undefined ? undefined : definitionType(absolute);
  if (defType !== undefined) {
    types.add(defType);
    return;
  }
  const target = resolveRef(index, node.$ref, nodeBase);
  if (target !== undefined) sameValueTypes(index, target.schema, target.base, seen, types);
}

export interface CheckOptions {
  /** Other schema documents that `$ref` may point to, identified by their `$id`; they are followed but not checked. */
  schemas?: readonly Schema[];
}

/**
 * Checks every `estype` of a schema without compiling it
 * (`COMPILE_INVALID_ESTYPE`): `ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`,
 * `ESTYPE_SUBSCHEMA` (no `estype` together with a `$ref` whose target also has
 * `estype`) and `ESTYPE_CONFLICT` (no two different `estype` values on the
 * same value, through `allOf` and `$ref`). References that cannot be resolved
 * inside the schema, in `options.schemas` or to the definitions document are
 * not followed. Throws an `EstypeError` whose `path` is the path of the
 * subschema.
 */
export function checkSchema(schema: Schema, options: CheckOptions = {}): void {
  assertSchema(schema, []);
  const index = createIndex();
  for (const doc of options.schemas ?? []) indexDocument(index, doc);
  indexDocument(index, schema);
  const visit = (node: unknown, path: Path): void => {
    assertSchema(node, path);
    if (!isObject(node)) return;
    if (Object.hasOwn(node, 'estype')) {
      checkEstype(node.estype, path);
      if (typeof node.$ref === 'string') {
        const base = index.baseOf.get(node) as string;
        if (hasEstype(index, { $ref: node.$ref }, base, new Set())) {
          throw new EstypeError('ESTYPE_SUBSCHEMA', `estype must not appear together with a $ref to a subschema that also has estype (${node.$ref})`, { path });
        }
      }
    }
    for (const child of children(node)) visit(child.schema, [...path, ...child.segments]);
  };
  visit(schema, []);
  // A second pass, so a malformed estype is reported as such before a conflict.
  const conflicts = (node: unknown, path: Path): void => {
    if (!isObject(node)) return;
    const types = new Set<string>();
    sameValueTypes(index, node, index.baseOf.get(node) as string, new Set(), types);
    if (types.size > 1) {
      throw new EstypeError('ESTYPE_CONFLICT', `different estype values apply to the same value: ${[...types].map((t) => JSON.stringify(t)).join(', ')}`, { path });
    }
    for (const child of children(node)) conflicts(child.schema, [...path, ...child.segments]);
  };
  conflicts(schema, []);
}
