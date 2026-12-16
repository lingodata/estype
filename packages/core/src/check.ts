import { DEFINITIONS_ID, ES_TYPES } from './constants.ts';
import { EstypeError } from './errors.ts';
import { isObject, type Path, type Schema } from './json.ts';
import { checkEstype } from './keyword.ts';
import { createIndex, indexDocument, resolveRef, resolveUri, type SchemaIndex } from './resolve.ts';
import { assertSchema, children } from './schema-walk.ts';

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

/**
 * True when the target of `ref` (resolved against `base`) has `estype`, or is
 * only a `$ref` (directly or through other `$ref`-only subschemas) to the
 * definitions document. A cycle of `$ref`-only subschemas is `false`.
 */
function hasEstype(index: SchemaIndex, ref: string, base: string): boolean {
  const seen = new Set<object>();
  let node: unknown = { $ref: ref };
  let nodeBase = base;
  for (;;) {
    if (!isObject(node) || seen.has(node)) return false;
    seen.add(node);
    if (Object.hasOwn(node, 'estype')) return true;
    if (typeof node.$ref !== 'string') return false;
    const absolute = resolveUri(node.$ref, nodeBase);
    if (absolute !== undefined && definitionType(absolute) !== undefined) return true;
    const target = resolveRef(index, node.$ref, nodeBase);
    if (target === undefined) return false;
    node = target.schema;
    nodeBase = target.base;
  }
}

type Step = { readonly node: unknown; readonly base: string; readonly ref?: undefined } | { readonly ref: string; readonly base: string };

/**
 * `ESTYPE_CONFLICT`: the `estype` values of the subschemas that apply to the
 * same value as `node`: `node` itself and those reached through entries of
 * `allOf` and through `$ref`, repeatedly (not the branches of `anyOf`, `oneOf`
 * and `not`), in the order a depth-first walk finds them (the node, its `allOf`
 * entries, then its `$ref`). A `$ref` to an entry of the definitions document
 * counts as its ES type (`DEFS_EQUIVALENT`). Unresolved references are not
 * followed. Iterative, with an explicit stack.
 */
function sameValueTypes(index: SchemaIndex, node: Schema, base: string): Set<string> {
  const types = new Set<string>();
  const seen = new Set<object>();
  const stack: Step[] = [{ node, base }];
  while (stack.length > 0) {
    const step = stack.pop() as Step;
    if (step.ref !== undefined) {
      const absolute = resolveUri(step.ref, step.base);
      const defType = absolute === undefined ? undefined : definitionType(absolute);
      if (defType !== undefined) types.add(defType);
      else {
        const target = resolveRef(index, step.ref, step.base);
        if (target !== undefined) stack.push({ node: target.schema, base: target.base });
      }
      continue;
    }
    const current = step.node;
    if (!isObject(current) || seen.has(current)) continue;
    seen.add(current);
    const nodeBase = index.baseOf.get(current) ?? step.base;
    if (typeof current.estype === 'string') types.add(current.estype);
    // Pushed in reverse: the allOf entries are walked first, in order, then the $ref.
    if (typeof current.$ref === 'string') stack.push({ ref: current.$ref, base: nodeBase });
    if (Array.isArray(current.allOf)) {
      const entries = current.allOf as unknown[];
      for (let i = entries.length - 1; i >= 0; i--) stack.push({ node: entries[i], base: nodeBase });
    }
  }
  return types;
}

// --- memoized walks -----------------------------------------------------------------
//
// The two walks above start again from every subschema that needs them, so a
// schema whose subschemas share a long $ref chain or a large allOf group costs
// time proportional to the square of its size. Within one `checkSchema` call,
// the memoized walks below give the same answers in linear time: the result of
// hasEstype is stored for each target, and the set of estype values for each
// subschema is computed once, with the cycles of the allOf/$ref graph merged
// (Tarjan's strongly connected components, iterative).
//
// Both walks mark a subschema as seen by its object, not by the pair (object,
// base URI). The answers only depend on the object when every object is
// reached with a single base URI, which always holds for a schema read from
// JSON (a tree, where an object that is not indexed takes the base URI of its
// closest indexed ancestor). When an object shows up with two base URIs
// (objects shared on purpose in code), the call starts over with the walks
// above, whose answers are the reference.

/** Thrown by the memoized walks when an object is reached with two base URIs. */
const MIXED_BASES = Symbol('mixed base URIs');

/** Up to two distinct estype values: none, one, or more than one. */
const MANY = Symbol('more than one estype');
type TypeSummary = string | typeof MANY | undefined;
const join = (a: TypeSummary, b: TypeSummary): TypeSummary => (a === undefined ? b : b === undefined || a === b ? a : MANY);

interface Vertex {
  readonly base: string;
  /** estype of the node and the ES type of its $ref to the definitions document. */
  readonly own: TypeSummary;
  /** allOf entries and the $ref target, each with the base URI it is reached with. */
  readonly next: readonly (readonly [unknown, string])[];
  index: number;
  low: number;
  onStack: boolean;
  /** Summary of every subschema reached from this one; `null` until its component is done. */
  summary: TypeSummary | null;
}

interface Walks {
  hasEstype(ref: string, base: string): boolean;
  conflicts(node: Record<string, unknown>, base: string): boolean;
}

const plainWalks = (index: SchemaIndex): Walks => ({
  hasEstype: (ref, base) => hasEstype(index, ref, base),
  conflicts: (node, base) => sameValueTypes(index, node, base).size > 1,
});

function memoizedWalks(index: SchemaIndex): Walks {
  const estypeOf = new Map<object, { readonly base: string; result: boolean | undefined }>();
  const vertices = new Map<object, Vertex>();
  let counter = 0;

  const vertexOf = (node: Record<string, unknown>, base: string): Vertex => {
    const nodeBase = index.baseOf.get(node) ?? base;
    const known = vertices.get(node);
    if (known !== undefined) {
      if (known.base !== nodeBase) throw MIXED_BASES;
      return known;
    }
    let own: TypeSummary = typeof node.estype === 'string' ? node.estype : undefined;
    const next: (readonly [unknown, string])[] = [];
    if (Array.isArray(node.allOf)) for (const s of node.allOf as unknown[]) next.push([s, nodeBase]);
    if (typeof node.$ref === 'string') {
      const absolute = resolveUri(node.$ref, nodeBase);
      const defType = absolute === undefined ? undefined : definitionType(absolute);
      if (defType !== undefined) own = join(own, defType);
      else {
        const target = resolveRef(index, node.$ref, nodeBase);
        if (target !== undefined) next.push([target.schema, target.base]);
      }
    }
    const vertex: Vertex = { base: nodeBase, own, next, index: -1, low: -1, onStack: false, summary: null };
    vertices.set(node, vertex);
    return vertex;
  };

  const summaryOf = (node: Record<string, unknown>, base: string): TypeSummary => {
    const root = vertexOf(node, base);
    if (root.summary !== null) return root.summary;
    const stack: Vertex[] = [];
    const work: { readonly vertex: Vertex; edge: number }[] = [];
    const open = (vertex: Vertex): void => {
      vertex.index = vertex.low = counter++;
      vertex.onStack = true;
      stack.push(vertex);
      work.push({ vertex, edge: 0 });
    };
    open(root);
    while (work.length > 0) {
      const frame = work[work.length - 1] as { readonly vertex: Vertex; edge: number };
      const { vertex } = frame;
      if (frame.edge < vertex.next.length) {
        const [target, targetBase] = vertex.next[frame.edge++] as readonly [unknown, string];
        if (!isObject(target)) continue;
        const w = vertexOf(target, targetBase);
        if (w.index < 0) open(w);
        else if (w.onStack) vertex.low = Math.min(vertex.low, w.index);
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent !== undefined) parent.vertex.low = Math.min(parent.vertex.low, vertex.low);
      if (vertex.low !== vertex.index) continue;
      const members: Vertex[] = [];
      let member: Vertex;
      do {
        member = stack.pop() as Vertex;
        member.onStack = false;
        members.push(member);
      } while (member !== vertex);
      let summary: TypeSummary = undefined;
      for (const m of members) summary = join(summary, m.own);
      for (const m of members) {
        for (const [target] of m.next) {
          const done = isObject(target) ? (vertices.get(target) as Vertex).summary : null;
          if (done !== null) summary = join(summary, done);
        }
      }
      for (const m of members) m.summary = summary;
    }
    return (root as Vertex).summary as TypeSummary;
  };

  return {
    hasEstype(ref, base) {
      // The first step is the $ref of the subschema itself, as in hasEstype.
      const absolute = resolveUri(ref, base);
      if (absolute !== undefined && definitionType(absolute) !== undefined) return true;
      const first = resolveRef(index, ref, base);
      if (first === undefined) return false;
      const path: object[] = [];
      let node: unknown = first.schema;
      let nodeBase = first.base;
      let result: boolean;
      for (;;) {
        if (!isObject(node)) {
          result = false;
          break;
        }
        const known = estypeOf.get(node);
        if (known !== undefined) {
          if (known.base !== nodeBase) throw MIXED_BASES;
          // No result yet: the node is on the current path, so this is a cycle.
          result = known.result ?? false;
          break;
        }
        estypeOf.set(node, { base: nodeBase, result: undefined });
        path.push(node);
        if (Object.hasOwn(node, 'estype')) {
          result = true;
          break;
        }
        if (typeof node.$ref !== 'string') {
          result = false;
          break;
        }
        const absoluteRef = resolveUri(node.$ref, nodeBase);
        if (absoluteRef !== undefined && definitionType(absoluteRef) !== undefined) {
          result = true;
          break;
        }
        const target = resolveRef(index, node.$ref, nodeBase);
        if (target === undefined) {
          result = false;
          break;
        }
        node = target.schema;
        nodeBase = target.base;
      }
      for (const p of path) (estypeOf.get(p) as { result: boolean | undefined }).result = result;
      return result;
    },
    conflicts: (node, base) => summaryOf(node, base) === MANY,
  };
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
  try {
    checkWith(index, schema, memoizedWalks(index));
  } catch (error) {
    if (error !== MIXED_BASES) throw error;
    checkWith(index, schema, plainWalks(index));
  }
}

function checkWith(index: SchemaIndex, schema: Schema, walks: Walks): void {
  const visit = (node: unknown, path: Path): void => {
    assertSchema(node, path);
    if (!isObject(node)) return;
    if (Object.hasOwn(node, 'estype')) {
      checkEstype(node.estype, path);
      if (typeof node.$ref === 'string') {
        const base = index.baseOf.get(node) as string;
        if (walks.hasEstype(node.$ref, base)) {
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
    const base = index.baseOf.get(node) as string;
    if (walks.conflicts(node, base)) {
      // The message lists the values in the order of the depth-first walk.
      const types = sameValueTypes(index, node, base);
      throw new EstypeError('ESTYPE_CONFLICT', `different estype values apply to the same value: ${[...types].map((t) => JSON.stringify(t)).join(', ')}`, { path });
    }
    for (const child of children(node)) conflicts(child.schema, [...path, ...child.segments]);
  };
  conflicts(schema, []);
}
