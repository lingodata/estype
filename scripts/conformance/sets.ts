// ECSON type sets for the vector files that declare `typeSets` (conformance/README.md, section 5).
// The host extensions (descriptions bson.*, rel, error) are adapted from the ECSON reference runner
// (scripts/conformance.ts of ecson c94d306), so that both runners read the descriptions alike.
import type { TypeSet } from '@ecson/core';
import { build, compare, type HostExtension } from './host.ts';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };

export interface LoadedSet {
  set: TypeSet;
  ext: Record<string, HostExtension>;
}

/**
 * Loads `@ecson/bson` and the References and Error sets of `@ecson/core` (on by default in its codecs since 0.2.0);
 * a set that fails to load is the reason to skip its files.
 */
export async function loadSets(): Promise<Record<string, LoadedSet | string>> {
  const out: Record<string, LoadedSet | string> = {};
  try {
    const m = (await import('@ecson/bson' as string)) as Record<string, any>;
    if (!m.bson) throw new Error('@ecson/bson does not export bson');
    const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    const b64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
    out.bson = {
      set: m.bson,
      ext: {
        bson: {
          build(d) {
            switch (d.type) {
              case 'bson.objectId': return new m.ObjectId(d.hex);
              case 'bson.binary': return new m.Binary(Uint8Array.from(atob(d.base64 as string), (c) => c.charCodeAt(0)), d.subType);
              case 'bson.decimal128': return new m.Decimal128(d.value);
              case 'bson.timestamp': return new m.Timestamp({ t: d.t, i: d.i });
              case 'bson.minKey': return new m.MinKey();
              case 'bson.maxKey': return new m.MaxKey();
              default: throw new Error(`unknown description ${String(d.type)}`);
            }
          },
          compare(a, d) {
            switch (d.type) {
              case 'bson.objectId': return a instanceof m.ObjectId && hex(a.bytes) === String(d.hex).toLowerCase() ? undefined : `expected ObjectId ${String(d.hex)}`;
              case 'bson.binary': return a instanceof m.Binary && b64(a.bytes) === d.base64 && a.subType === d.subType ? undefined : `expected Binary ${String(d.base64)}/${String(d.subType)}`;
              case 'bson.decimal128': return a instanceof m.Decimal128 && a.value === d.value ? undefined : `expected Decimal128 ${String(d.value)}, got ${String(a?.value)}`;
              case 'bson.timestamp': return a instanceof m.Timestamp && a.t === d.t && a.i === d.i ? undefined : `expected Timestamp ${String(d.t)}/${String(d.i)}`;
              case 'bson.minKey': return a instanceof m.MinKey ? undefined : 'expected MinKey';
              case 'bson.maxKey': return a instanceof m.MaxKey ? undefined : 'expected MaxKey';
              default: return `unknown description ${String(d.type)}`;
            }
          },
        },
      },
    };
  } catch (error) {
    out.bson = `@ecson/bson not available: ${(error as Error).message}`;
  }
  try {
    const m = (await import('@ecson/core' as string)) as Record<string, any>;
    if (!m.references) throw new Error('@ecson/core does not export references');
    out.references = {
      set: m.references,
      ext: {
        rel: {
          build: (d) => new m.Rel(d.value),
          compare: (a, d) => (a instanceof m.Rel && jsonEqual(a.value, d.value) ? undefined : `expected Rel ${JSON.stringify(d.value)}, got ${safeJson(a)}`),
        },
      },
    };
  } catch (error) {
    out.references = `References set of @ecson/core not available: ${(error as Error).message}`;
  }
  try {
    const m = (await import('@ecson/core' as string)) as Record<string, any>;
    if (!m.error) throw new Error('@ecson/core does not export error');
    out.error = { set: m.error, ext: { error: errorExtension(() => allExt) } };
  } catch (error) {
    out.error = `Error set of @ecson/core not available: ${(error as Error).message}`;
  }
  // Nested descriptions inside extension descriptions (the cause of an error).
  const allExt: Record<string, HostExtension> = {};
  for (const s of Object.values(out)) if (typeof s !== 'string') Object.assign(allExt, s.ext);
  return out;
}

const NATIVE_ERRORS = ['Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'AggregateError'];

/** Description `error` (ecson conformance/README.md, section 4). */
function errorExtension(nested: () => Record<string, HostExtension>): HostExtension {
  const G = globalThis as unknown as Record<string, any>;
  const hidden = (target: object, key: string, value: unknown): void => {
    Object.defineProperty(target, key, { value, writable: true, enumerable: false, configurable: true });
  };
  return {
    build(d) {
      const name = d.name as string;
      const opts = 'cause' in d ? { cause: build(d.cause as Json, nested()) } : undefined;
      const errors = 'errors' in d ? (build(d.errors as Json, nested()) as unknown[]) : undefined;
      let e: Error;
      if (name === 'AggregateError') e = new G.AggregateError(errors ?? [], d.message, opts);
      else if (NATIVE_ERRORS.includes(name)) e = new G[name](d.message, opts);
      else {
        e = new Error(d.message as string, opts);
        hidden(e, 'name', name);
      }
      if (errors !== undefined && name !== 'AggregateError') hidden(e, 'errors', errors);
      if ('stack' in d) hidden(e, 'stack', d.stack);
      return e;
    },
    compare(a, d) {
      const name = d.name as string;
      const proto = NATIVE_ERRORS.includes(name) ? G[name].prototype : Error.prototype;
      if (typeof a !== 'object' || a === null || Object.getPrototypeOf(a) !== proto) return `expected ${NATIVE_ERRORS.includes(name) ? name : 'Error'} prototype, got ${safeJson(a)}`;
      if (a.name !== name) return `expected name ${JSON.stringify(name)}, got ${JSON.stringify(a.name)}`;
      if (a.message !== d.message) return `expected message ${JSON.stringify(d.message)}, got ${JSON.stringify(a.message)}`;
      if ('cause' in d !== Object.hasOwn(a, 'cause')) return 'cause' in d ? 'expected own cause' : `unexpected own cause ${safeJson(a.cause)}`;
      if ('cause' in d) {
        const diff = compare(a.cause, d.cause as Json, nested(), 'cause');
        if (diff !== undefined) return diff;
      }
      if ('errors' in d || name === 'AggregateError') {
        const diff = compare(a.errors, (d.errors ?? []) as Json, nested(), 'errors');
        if (diff !== undefined) return diff;
      } else if (Object.hasOwn(a, 'errors')) return 'unexpected own errors';
      if ('stack' in d && a.stack !== d.stack) return `expected stack ${JSON.stringify(d.stack)}, got ${JSON.stringify(a.stack)}`;
      return undefined;
    },
  };
}

const isJsonContainer = (v: object): boolean => Array.isArray(v) || [Object.prototype, null].includes(Object.getPrototypeOf(v));

export function jsonEqual(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Object.is(a, b);
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  if (!isJsonContainer(a) || !isJsonContainer(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && jsonEqual((a as Obj)[k], (b as Obj)[k]));
}

export function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? `${x}n` : x));
  } catch {
    return String(v);
  }
}
