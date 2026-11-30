// Index of the schema resources of one or more documents, and resolution of
// `$ref` (JSON Schema 2020-12, section 8.2 and 9): `$id` changes the base URI,
// `$anchor` and `$dynamicAnchor` name subschemas, fragments that start with
// "/" are JSON Pointers from the resource root.
import { isObject, toPointer, type Path, type Schema } from './json.ts';
import { children } from './schema-walk.ts';

/** Base URI of documents without `$id`. */
export const DEFAULT_BASE = 'urn:estype:root';

export interface SchemaIndex {
  /** Resource roots by absolute URI (without fragment). */
  readonly resources: Map<string, Schema>;
  /** Subschemas by absolute URI with anchor fragment (`$anchor`, `$dynamicAnchor`). */
  readonly anchors: Map<string, Schema>;
  /** Base URI of each indexed subschema object. */
  readonly baseOf: WeakMap<object, string>;
  /** Location of each indexed subschema object: base URI of its document and JSON Pointer from the document root. */
  readonly locationOf: WeakMap<object, SchemaLocation>;
}

export interface SchemaLocation {
  /** Base URI of the document root (its `$id`, or the base it was indexed with). */
  readonly document: string;
  /** JSON Pointer from the document root. */
  readonly pointer: string;
}

/** Resolved reference: the target subschema and its base URI. */
export interface Resolved {
  readonly schema: Schema;
  readonly base: string;
}

// WHATWG URL, standard in every supported runtime (not in the ES lib typings).
const URLCtor = (globalThis as unknown as { URL: new (url: string, base?: string) => { readonly href: string } }).URL;

/** Resolves a URI reference against a base; `undefined` when it cannot be resolved. */
export function resolveUri(ref: string, base: string): string | undefined {
  try {
    return new URLCtor(ref, base).href;
  } catch {
    try {
      return new URLCtor(ref).href;
    } catch {
      return undefined;
    }
  }
}

const splitFragment = (uri: string): [string, string] => {
  const i = uri.indexOf('#');
  return i < 0 ? [uri, ''] : [uri.slice(0, i), uri.slice(i + 1)];
};

/** Creates an empty index. */
export const createIndex = (): SchemaIndex => ({ resources: new Map(), anchors: new Map(), baseOf: new WeakMap(), locationOf: new WeakMap() });

/** Adds a document to an index; returns the base URI of its root. */
export function indexDocument(index: SchemaIndex, root: Schema, base: string = DEFAULT_BASE): string {
  const rootBase = isObject(root) && typeof root.$id === 'string' ? (resolveUri(splitFragment(root.$id)[0], base) ?? base) : base;
  const visit = (node: unknown, parentBase: string, path: Path): void => {
    if (!isObject(node)) {
      if (path.length === 0 && typeof node === 'boolean') index.resources.set(splitFragment(parentBase)[0], node);
      return;
    }
    let nodeBase = parentBase;
    if (typeof node.$id === 'string') {
      const [uri] = splitFragment(node.$id);
      if (uri !== '') nodeBase = resolveUri(uri, parentBase) ?? parentBase;
    }
    nodeBase = splitFragment(nodeBase)[0];
    if (path.length === 0 || nodeBase !== parentBase) {
      if (!index.resources.has(nodeBase)) index.resources.set(nodeBase, node);
    }
    if (!index.baseOf.has(node)) {
      index.baseOf.set(node, nodeBase);
      index.locationOf.set(node, { document: rootBase, pointer: toPointer(path) });
    }
    for (const key of ['$anchor', '$dynamicAnchor']) {
      const anchor = node[key];
      if (typeof anchor === 'string' && !index.anchors.has(`${nodeBase}#${anchor}`)) index.anchors.set(`${nodeBase}#${anchor}`, node);
    }
    for (const child of children(node)) visit(child.schema, nodeBase, [...path, ...child.segments]);
  };
  visit(root, rootBase, []);
  return rootBase;
}

const decodeToken = (token: string): string => token.replaceAll('~1', '/').replaceAll('~0', '~');

/** Resolves a `$ref` value found in a subschema whose base URI is `base`. */
export function resolveRef(index: SchemaIndex, ref: string, base: string): Resolved | undefined {
  const absolute = resolveUri(ref, base);
  if (absolute === undefined) return undefined;
  const [uri, rawFragment] = splitFragment(absolute);
  let fragment: string;
  try {
    fragment = decodeURIComponent(rawFragment);
  } catch {
    return undefined;
  }
  const resource = index.resources.get(uri);
  if (resource === undefined) return undefined;
  if (fragment === '') return { schema: resource, base: uri };
  if (!fragment.startsWith('/')) {
    const target = index.anchors.get(`${uri}#${fragment}`);
    return target === undefined ? undefined : { schema: target, base: index.baseOf.get(target as object) ?? uri };
  }
  let node: unknown = resource;
  let nodeBase = uri;
  for (const token of fragment.slice(1).split('/').map(decodeToken)) {
    if (Array.isArray(node)) node = /^(0|[1-9][0-9]*)$/.test(token) ? node[Number(token)] : undefined;
    else if (isObject(node)) node = Object.hasOwn(node, token) ? node[token] : undefined;
    else node = undefined;
    if (node === undefined) return undefined;
    if (isObject(node)) nodeBase = index.baseOf.get(node) ?? nodeBase;
  }
  if (typeof node !== 'boolean' && !isObject(node)) return undefined;
  return { schema: node, base: isObject(node) ? (index.baseOf.get(node) ?? nodeBase) : nodeBase };
}
