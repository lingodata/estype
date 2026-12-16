import {
  DEFINITIONS_ID,
  EstypeError,
  checkSchema,
  createIndex,
  definitions,
  indexDocument,
  isCompiledEstype,
  isObject,
  jsonEqual,
  resolveRef,
  resolveUri,
  tagOf,
  toPointer,
  type Path,
  type Schema,
  type SchemaIndex,
  type SchemaLocation,
  type SchemaObject,
} from '../index.ts';
import { convertValue, isEcsonForm, isJsonValue, type EcsonCodec } from './value.ts';

/**
 * Decides whether a conditional subschema (`anyOf`, `oneOf`, `if`, `contains`)
 * applies to a value. `value` is the input value, before conversion;
 * `location` is where `schema` sits in its document (base URI of the document
 * and JSON Pointer), for validators that compile documents by URI. Returning
 * `undefined` falls back to the approximate check.
 */
export type ValidateHook = (schema: Schema, value: unknown, location: SchemaLocation | undefined) => boolean | undefined;

export interface ConvertOptions {
  /** ECSON codec that knows the types to convert (default: `@ecson/core`, core type set). */
  codec?: EcsonCodec;
  /** Other schema documents that `$ref` may point to, identified by their `$id`. The definitions document is always available. */
  schemas?: readonly Schema[];
  /** Validator for conditional applicators; without it, an approximate check is used (see README). */
  validate?: ValidateHook;
  /** Called with the absolute URI (without fragment) of a document that `$ref` points to and that is not indexed yet. */
  load?: (uri: string) => Schema | undefined;
}

interface Context {
  readonly index: SchemaIndex;
  readonly codec: EcsonCodec | undefined;
  readonly validate: ValidateHook | undefined;
  readonly load: ((uri: string) => Schema | undefined) | undefined;
  /** Subschemas being applied at each value location, to stop `$ref` cycles that do not descend into the value. */
  readonly active: Map<string, Set<object>>;
  /** State of the converter shared by its calls (the index grows with `load`). */
  readonly shared: Shared;
  /** Results of `walk` in this call, for the subschemas in `shared.memoizable` (see `walk`). */
  readonly memo: Memo;
}

interface Shared {
  readonly root: Schema;
  readonly rootBase: string;
  /** Incremented each time `load` adds a document to the index. */
  generation: number;
  /** Subschemas whose `walk` results may be stored, computed for `memoizableGeneration`. */
  memoizable: Set<object> | undefined;
  memoizableGeneration: number;
}

/** Results by subschema, base URI, value location and input value, for one generation of the index. */
interface Memo {
  generation: number;
  readonly results: Map<object, Map<string, Map<string, Map<unknown, unknown>>>>;
}

/** Converts values for one schema; returned by `createConverter`. */
export type Converter = (value: unknown) => unknown;

/**
 * Builds a converter for a schema (raw or compiled): a function that takes a
 * value already read as JSON and returns a copy in which every value under a
 * subschema with `estype` (or a `$ref` to the definitions document) is the
 * native value of its ES type, from the ECSON form or the plain JSON form
 * (spec section 4). Other values are kept as they are. The input is never
 * changed. The form is decided for each value on its own, so a document may
 * mix both (`CONVERT_FORM_PER_FIELD`).
 *
 * The schema is checked first, as `compile` does (`checkSchema`,
 * `COMPILE_INVALID_ESTYPE`): an invalid `estype`, or two different `estype`
 * values on the same value (`ESTYPE_CONFLICT`), throws here, before any value.
 * The converter throws an `EstypeError` (`CONVERT_FAIL`, `CONVERT_UNSUPPORTED`,
 * `REF_UNRESOLVED`), or an `EcsonError` (`TYPEDEF_VALIDATE`) for a malformed
 * ECSON form (`CONVERT_MALFORMED_ECSON`), whose `path` is the path of the
 * value.
 */
export function createConverter(schema: Schema, options: ConvertOptions = {}): Converter {
  checkSchema(schema, { schemas: options.schemas ?? [] });
  const index = createIndex();
  indexDocument(index, definitions, DEFINITIONS_ID);
  for (const doc of options.schemas ?? []) indexDocument(index, doc);
  const base = indexDocument(index, schema);
  const shared: Shared = { root: schema, rootBase: base, generation: 0, memoizable: undefined, memoizableGeneration: -1 };
  return (value) =>
    walk({ index, codec: options.codec, validate: options.validate, load: options.load, active: new Map(), shared, memo: { generation: 0, results: new Map() } }, schema, base, value, []);
}

/** Converts a value with a schema in one call; see `createConverter`. */
export const convert = (schema: Schema, value: unknown, options?: ConvertOptions): unknown => createConverter(schema, options)(value);

// --- copy on write ------------------------------------------------------------

/** Copy of an array or plain object, keeping `__proto__` keys as own properties. */
function shallowCopy(value: unknown[] | Record<string, unknown>): unknown[] | Record<string, unknown> {
  if (Array.isArray(value)) return [...value];
  const copy = Object.create(Object.getPrototypeOf(value)) as Record<string, unknown>;
  for (const key of Object.keys(value)) define(copy, key, value[key]);
  return copy;
}

const define = (target: object, key: string | number, value: unknown): void => {
  Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
};

/** Replaces members of a container, copying it on the first change. */
class Writer {
  private copied = false;
  value: unknown[] | Record<string, unknown>;
  constructor(value: unknown[] | Record<string, unknown>) {
    this.value = value;
  }
  get(key: string | number): unknown {
    return (this.value as Record<string | number, unknown>)[key];
  }
  set(key: string | number, next: unknown): void {
    if (Object.is(this.get(key), next)) return;
    if (!this.copied) {
      this.value = shallowCopy(this.value);
      this.copied = true;
    }
    define(this.value, key, next);
  }
}

// --- walk -------------------------------------------------------------------------

const isPlainObject = (value: unknown): value is Record<string, unknown> => isObject(value) && isJsonValue(value);

function resolve(ctx: Context, ref: string, base: string, path: Path): { schema: Schema; base: string } {
  let target = resolveRef(ctx.index, ref, base);
  if (target === undefined && ctx.load !== undefined) {
    const uri = resolveUri(ref, base)?.split('#')[0];
    const doc = uri === undefined || ctx.index.resources.has(uri) ? undefined : ctx.load(uri);
    if (doc !== undefined) {
      indexDocument(ctx.index, doc, uri);
      ctx.shared.generation++;
      target = resolveRef(ctx.index, ref, base);
    }
  }
  if (target === undefined) throw new EstypeError('REF_UNRESOLVED', `cannot resolve $ref ${JSON.stringify(ref)} (base ${base}); pass the document in options.schemas`, { path });
  return target;
}

// Memory of walk results. A subschema reached through several allOf/$ref
// paths at the same value location (a diamond: d_i = allOf of two $ref to
// d_{i+1}) would be applied once per path, and the number of paths grows
// exponentially with the depth. Within one converter call, the result of
// walk(node, base, value, location) is stored and reused when the node is in
// no cycle of the same-location graph (the edges walk follows without moving
// to another value location: $ref, $dynamicRef, allOf, anyOf, oneOf,
// if/then/else, dependentSchemas and the plain branch of a compiled estype).
// For such a node, no subschema that is being applied at the location (they
// all reach it) can be reached from it again, so the cycle guard never cuts
// its walk short, and its result depends only on the key: walk reads nothing
// else, and the index only changes through load, which starts a new
// generation (the memory and the graph are recomputed, and a walk that saw a
// load is not stored). This assumes, as the rest of the walk does, that
// schemas are data and that the validate hook and the codec give the same
// answer for the same arguments (they are called fewer times).

/** Key of -0 in the memory (a Map does not tell it from 0). */
const NEGATIVE_ZERO = Symbol('-0');

/** Subschemas to memoize for the current generation of the index. */
function memoizable(ctx: Context): Set<object> {
  const shared = ctx.shared;
  if (shared.memoizable === undefined || shared.memoizableGeneration !== shared.generation) {
    shared.memoizable = outsideSameLocationCycles(ctx.index, shared.root, shared.rootBase);
    shared.memoizableGeneration = shared.generation;
  }
  return shared.memoizable;
}

/** Stored results for (node, base, location), or `undefined` when the node is not memoized. */
function memoFor(ctx: Context, node: object, base: string, key: string): Map<unknown, unknown> | undefined {
  if (!memoizable(ctx).has(node)) return undefined;
  const memo = ctx.memo;
  if (memo.generation !== ctx.shared.generation) {
    memo.results.clear();
    memo.generation = ctx.shared.generation;
  }
  let byBase = memo.results.get(node);
  if (byBase === undefined) memo.results.set(node, (byBase = new Map()));
  let byKey = byBase.get(base);
  if (byKey === undefined) byBase.set(base, (byKey = new Map()));
  let byValue = byKey.get(key);
  if (byValue === undefined) byKey.set(key, (byValue = new Map()));
  return byValue;
}

function walk(ctx: Context, node: Schema, base: string, value: unknown, path: Path): unknown {
  if (typeof node === 'boolean') return value;
  const key = toPointer(path);
  let active = ctx.active.get(key);
  if (active?.has(node)) return value;
  const nodeBase = ctx.index.baseOf.get(node) ?? base;
  const memo = memoFor(ctx, node, nodeBase, key);
  const valueKey = Object.is(value, -0) ? NEGATIVE_ZERO : value;
  if (memo?.has(valueKey)) return memo.get(valueKey);
  if (active === undefined) ctx.active.set(key, (active = new Set()));
  active.add(node);
  const generation = ctx.shared.generation;
  try {
    const result = apply(ctx, node, nodeBase, value, path);
    if (memo !== undefined && generation === ctx.shared.generation) memo.set(valueKey, result);
    return result;
  } finally {
    active.delete(node);
  }
}

const isNode = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * The subschemas reachable from the root (with the index as it is now; `load`
 * is not called) that are in no cycle of the same-location graph, by object.
 * The edges are a superset of those walk follows, for every base URI an object
 * is reached with.
 */
function outsideSameLocationCycles(index: SchemaIndex, root: Schema, rootBase: string): Set<object> {
  const bases = new Map<object, Set<string>>();
  const next = new Map<object, Set<object>>();
  const pending: [unknown, string][] = [[root, rootBase]];
  while (pending.length > 0) {
    const [node, base] = pending.pop() as [unknown, string];
    if (!isNode(node)) continue;
    const nodeBase = index.baseOf.get(node) ?? base;
    let seen = bases.get(node);
    if (seen?.has(nodeBase)) continue;
    if (seen === undefined) {
      bases.set(node, (seen = new Set()));
      next.set(node, new Set());
    }
    seen.add(nodeBase);
    const edges = next.get(node) as Set<object>;
    const same = (target: unknown, targetBase: string): void => {
      if (isNode(target)) edges.add(target);
      pending.push([target, targetBase]);
    };
    const below = (target: unknown): void => {
      pending.push([target, nodeBase]);
    };
    for (const keyword of ['$ref', '$dynamicRef']) {
      const ref = node[keyword];
      if (typeof ref !== 'string') continue;
      const target = resolveRef(index, ref, nodeBase);
      if (target !== undefined) same(target.schema, target.base);
    }
    if (typeof node.estype === 'string' && !Array.isArray(node) && isCompiledEstype(node)) {
      same(((node.oneOf as SchemaObject[])[1]!.allOf as Schema[])[0], nodeBase);
    }
    for (const keyword of ['allOf', 'anyOf', 'oneOf']) {
      const list = node[keyword];
      if (Array.isArray(list)) for (const s of list) same(s, nodeBase);
    }
    for (const keyword of ['if', 'then', 'else']) if (node[keyword] !== undefined) same(node[keyword], nodeBase);
    if (isObject(node.dependentSchemas)) for (const s of Object.values(node.dependentSchemas)) same(s, nodeBase);
    for (const keyword of ['properties', 'patternProperties']) {
      const map = node[keyword];
      if (isObject(map)) for (const s of Object.values(map)) below(s);
    }
    for (const keyword of ['prefixItems', 'items']) {
      const list = node[keyword];
      if (Array.isArray(list)) for (const s of list) below(s);
    }
    for (const keyword of ['additionalProperties', 'unevaluatedProperties', 'items', 'additionalItems', 'contains', 'unevaluatedItems']) below(node[keyword]);
  }

  // Tarjan's strongly connected components, iterative.
  const cyclic = new Set<object>();
  const order = new Map<object, { index: number; low: number; onStack: boolean }>();
  const stack: object[] = [];
  let counter = 0;
  for (const start of next.keys()) {
    if (order.has(start)) continue;
    const work: { readonly node: object; readonly edges: Iterator<object> }[] = [];
    const open = (node: object): void => {
      order.set(node, { index: counter, low: counter, onStack: true });
      counter++;
      stack.push(node);
      work.push({ node, edges: (next.get(node) as Set<object>).values() });
    };
    open(start);
    while (work.length > 0) {
      const frame = work[work.length - 1] as { readonly node: object; readonly edges: Iterator<object> };
      const info = order.get(frame.node) as { index: number; low: number; onStack: boolean };
      const step = frame.edges.next();
      if (!step.done) {
        const target = order.get(step.value);
        if (target === undefined) open(step.value);
        else if (target.onStack) info.low = Math.min(info.low, target.index);
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent !== undefined) {
        const parentInfo = order.get(parent.node) as { low: number };
        parentInfo.low = Math.min(parentInfo.low, info.low);
      }
      if (info.low !== info.index) continue;
      const members: object[] = [];
      let member: object;
      do {
        member = stack.pop() as object;
        (order.get(member) as { onStack: boolean }).onStack = false;
        members.push(member);
      } while (member !== frame.node);
      if (members.length > 1 || (next.get(frame.node) as Set<object>).has(frame.node)) for (const m of members) cyclic.add(m);
    }
  }
  const out = new Set<object>();
  for (const node of next.keys()) if (!cyclic.has(node)) out.add(node);
  return out;
}

function apply(ctx: Context, node: SchemaObject, base: string, value: unknown, path: Path): unknown {
  const type = typeof node.estype === 'string' ? node.estype : undefined;
  if (type !== undefined) {
    // ECSON form: decoded as a whole, then the nested schemas apply to the
    // members (`CONVERT_NESTED`), at their path inside the form.
    if (isEcsonForm(value, type)) return applyMembers(ctx, node, base, convertValue(type, value, { codec: ctx.codec, path }), [...path, tagOf(type)]);
    if (value === null) return value;
    // Already native (for example read by an ECSON decoder): checked against the type.
    if (!isJsonValue(value)) return applyMembers(ctx, node, base, convertValue(type, value, { codec: ctx.codec, path }), path);
  }
  return type === undefined ? applyDeclared(ctx, node, base, value, path) : convertValue(type, applyDeclared(ctx, node, base, value, path), { codec: ctx.codec, path });
}

/**
 * `CONVERT_NESTED` for a value that is already native: the declared schema is
 * applied to the members of a `Set` (as an array of members) and of a `Map`
 * (as an array of `[key, value]` pairs, its plain JSON form), and the
 * collection is rebuilt when a member changed. Other native values have no
 * members to convert and are returned as they are.
 */
function applyMembers(ctx: Context, node: SchemaObject, base: string, native: unknown, path: Path): unknown {
  if (!(native instanceof Set) && !(native instanceof Map)) return native;
  const members = [...native];
  const out = applyDeclared(ctx, node, base, members, path);
  if (out === members) return native;
  return native instanceof Set ? new Set(out as unknown[]) : new Map(out as [unknown, unknown][]);
}

/** Applies the keywords of `node` other than `estype` to `value`; the value of a node with `estype` is converted by the caller. */
function applyDeclared(ctx: Context, node: SchemaObject, base: string, value: unknown, path: Path): unknown {
  const type = typeof node.estype === 'string' ? node.estype : undefined;
  let v = value;

  // In-place applicators: same value location.
  for (const keyword of ['$ref', '$dynamicRef']) {
    const ref = node[keyword];
    // $dynamicRef is resolved statically, like $ref (README: limits).
    if (typeof ref === 'string') {
      const target = resolve(ctx, ref, base, path);
      v = walk(ctx, target.schema, target.base, v, path);
    }
  }
  if (type !== undefined && isCompiledEstype(node)) {
    // The oneOf produced by compilation: not the ECSON form, so the plain branch
    // (`COMPILE_PLAIN_BRANCH`: its first allOf member is the plain schema).
    const plain = (node.oneOf as SchemaObject[])[1]!;
    v = walk(ctx, (plain.allOf as Schema[])[0] as Schema, base, v, path);
  } else {
    if (Array.isArray(node.allOf)) for (const s of node.allOf as Schema[]) v = walk(ctx, s, base, v, path);
    if (Array.isArray(node.anyOf)) for (const s of node.anyOf as Schema[]) if (applies(ctx, s, base, value)) v = walk(ctx, s, base, v, path);
    if (Array.isArray(node.oneOf)) {
      const branch = (node.oneOf as Schema[]).find((s) => applies(ctx, s, base, value));
      if (branch !== undefined) v = walk(ctx, branch, base, v, path);
    }
    if (node.if !== undefined) {
      const cond = node.if as Schema;
      if (applies(ctx, cond, base, value)) {
        v = walk(ctx, cond, base, v, path);
        if (node.then !== undefined) v = walk(ctx, node.then as Schema, base, v, path);
      } else if (node.else !== undefined) v = walk(ctx, node.else as Schema, base, v, path);
    }
  }
  if (isPlainObject(v)) {
    if (isObject(node.dependentSchemas)) {
      for (const [name, s] of Object.entries(node.dependentSchemas)) if (Object.hasOwn(v as object, name)) v = walk(ctx, s as Schema, base, v, path);
    }
    if (isPlainObject(v)) v = applyObject(ctx, node, base, v, path);
  } else if (Array.isArray(v)) v = applyArray(ctx, node, base, value, v, path);
  return v;
}

function applyObject(ctx: Context, node: SchemaObject, base: string, obj: Record<string, unknown>, path: Path): unknown {
  const out = new Writer(obj);
  const properties = isObject(node.properties) ? node.properties : {};
  const patterns = isObject(node.patternProperties) ? Object.entries(node.patternProperties).map(([p, s]) => [new RegExp(p, 'u'), s] as const) : [];
  for (const name of Object.keys(obj)) {
    let covered = false;
    if (Object.hasOwn(properties, name)) {
      out.set(name, walk(ctx, properties[name] as Schema, base, out.get(name), [...path, name]));
      covered = true;
    }
    for (const [re, s] of patterns) {
      if (re.test(name)) {
        out.set(name, walk(ctx, s as Schema, base, out.get(name), [...path, name]));
        covered = true;
      }
    }
    if (!covered && node.additionalProperties !== undefined) {
      out.set(name, walk(ctx, node.additionalProperties as Schema, base, out.get(name), [...path, name]));
      covered = true;
    }
    // unevaluatedProperties: approximated by the properties this subschema does not cover (README: limits).
    if (!covered && node.unevaluatedProperties !== undefined) {
      out.set(name, walk(ctx, node.unevaluatedProperties as Schema, base, out.get(name), [...path, name]));
    }
  }
  return out.value;
}

function applyArray(ctx: Context, node: SchemaObject, base: string, original: unknown, arr: unknown[], path: Path): unknown {
  const out = new Writer(arr);
  const items = node.items;
  const prefix = Array.isArray(node.prefixItems) ? (node.prefixItems as Schema[]) : Array.isArray(items) ? (items as Schema[]) : [];
  const rest = Array.isArray(items) ? node.additionalItems : items;
  const originals = Array.isArray(original) ? original : arr;
  arr.forEach((_, i) => {
    let covered = false;
    if (i < prefix.length) {
      out.set(i, walk(ctx, prefix[i] as Schema, base, out.get(i), [...path, i]));
      covered = true;
    } else if (rest !== undefined) {
      out.set(i, walk(ctx, rest as Schema, base, out.get(i), [...path, i]));
      covered = true;
    }
    if (node.contains !== undefined && applies(ctx, node.contains as Schema, base, originals[i])) {
      out.set(i, walk(ctx, node.contains as Schema, base, out.get(i), [...path, i]));
    }
    if (!covered && node.unevaluatedItems !== undefined) out.set(i, walk(ctx, node.unevaluatedItems as Schema, base, out.get(i), [...path, i]));
  });
  return out.value;
}

// --- conditional applicators ----------------------------------------------------------

function applies(ctx: Context, schema: Schema, base: string, value: unknown): boolean {
  if (typeof schema === 'boolean') return schema;
  const decided = ctx.validate?.(schema, value, ctx.index.locationOf.get(schema));
  if (decided !== undefined) return decided;
  return quickMatch(ctx, schema, ctx.index.baseOf.get(schema) ?? base, value, new Set());
}

const TYPE_CHECKS: Record<string, (v: unknown) => boolean> = {
  null: (v) => v === null,
  boolean: (v) => typeof v === 'boolean',
  number: (v) => typeof v === 'number',
  integer: (v) => typeof v === 'number' && Number.isInteger(v),
  string: (v) => typeof v === 'string',
  array: (v) => Array.isArray(v),
  object: (v) => isObject(v),
};

/**
 * Approximate validation used when no `validate` hook is given: checks
 * `type`, `const`, `enum`, `required`, `properties`, `additionalProperties:
 * false`, `items`, `prefixItems`, `allOf`, `anyOf`, `oneOf` (as "some"),
 * `$ref`, and the ECSON form of `estype`. Other keywords are taken as
 * satisfied.
 */
function quickMatch(ctx: Context, node: Schema, base: string, value: unknown, seen: Set<object>): boolean {
  if (typeof node === 'boolean') return node;
  if (seen.has(node)) return true;
  seen.add(node);
  const nodeBase = ctx.index.baseOf.get(node) ?? base;
  const sub = (s: unknown, v: unknown): boolean => quickMatch(ctx, s as Schema, nodeBase, v, seen);
  if (typeof node.estype === 'string' && isEcsonForm(value, node.estype)) return true;
  if (typeof node.$ref === 'string') {
    const target = resolveRef(ctx.index, node.$ref, nodeBase);
    if (target !== undefined && !quickMatch(ctx, target.schema, target.base, value, seen)) return false;
  }
  if (node.type !== undefined) {
    const types = Array.isArray(node.type) ? node.type : [node.type];
    if (!types.some((t) => TYPE_CHECKS[t as string]?.(value) ?? true)) return false;
  }
  if (Object.hasOwn(node, 'const') && !jsonEqual(node.const, value)) return false;
  if (Array.isArray(node.enum) && !node.enum.some((e) => jsonEqual(e, value))) return false;
  if (Array.isArray(node.allOf) && !node.allOf.every((s) => sub(s, value))) return false;
  if (Array.isArray(node.anyOf) && !node.anyOf.some((s) => sub(s, value))) return false;
  if (Array.isArray(node.oneOf) && !node.oneOf.some((s) => sub(s, value))) return false;
  if (isObject(value)) {
    if (Array.isArray(node.required) && !node.required.every((k) => typeof k === 'string' && Object.hasOwn(value, k))) return false;
    const properties = isObject(node.properties) ? node.properties : {};
    for (const [name, s] of Object.entries(properties)) if (Object.hasOwn(value, name) && !sub(s, value[name])) return false;
    if (node.additionalProperties === false) {
      const patterns = isObject(node.patternProperties) ? Object.keys(node.patternProperties).map((p) => new RegExp(p, 'u')) : [];
      if (Object.keys(value).some((k) => !Object.hasOwn(properties, k) && !patterns.some((re) => re.test(k)))) return false;
    }
  } else if (Array.isArray(value)) {
    const prefix = Array.isArray(node.prefixItems) ? node.prefixItems : Array.isArray(node.items) ? node.items : [];
    const rest = Array.isArray(node.items) ? node.additionalItems : node.items;
    if (!value.every((item, i) => (i < prefix.length ? sub(prefix[i], item) : rest === undefined || sub(rest, item)))) return false;
  }
  return true;
}
