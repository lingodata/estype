// Memory of walk results in the converter (X-896f1e7c1c, partial fix): the same results as
// the converter of commit 45654a9 (test/legacy/convert.ts) for every schema and value, and a
// diamond of allOf/$ref no longer costs time exponential in its depth.
import { readdirSync, readFileSync } from 'node:fs';
import { compile, type Schema } from '@estype/core';
import { assert, harness } from '../../../test-support/harness.ts';
import { createConverter, type ConvertOptions, type ValidateHook } from '../src/convert/index.ts';
import { createConverter as legacyCreateConverter, type Trace } from './legacy/convert.ts';

const { describe, test } = harness(import.meta.url);

const iso = '2024-01-15T00:00:00.000Z';

/** A value as text: native types, -0, key order and prototype included. */
function show(v: unknown): string {
  if (typeof v === 'bigint') return `${v}n`;
  if (Object.is(v, -0)) return '-0';
  if (typeof v === 'number' || typeof v === 'boolean' || v === null || v === undefined) return String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (v instanceof Date) return `Date(${v.getTime()})`;
  if (v instanceof RegExp) return `RegExp(${String(v)})`;
  if (v instanceof Set) return `Set(${[...v].map(show).join(',')})`;
  if (v instanceof Map) return `Map(${[...v].map(([k, x]) => `${show(k)}=>${show(x)}`).join(',')})`;
  if (Array.isArray(v)) return `[${v.map(show).join(',')}]`;
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    const name = proto === null ? 'null' : proto === Object.prototype ? '' : ((proto as { constructor?: { name?: string } }).constructor?.name ?? '?');
    return `${name}{${Object.keys(v as object).map((k) => `${JSON.stringify(k)}:${show((v as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return `${typeof v}:${String(v)}`;
}

/** What a conversion did: the result (and whether it is the input object), or the error. */
function outcome(fn: () => unknown, input: unknown): string {
  try {
    const result = fn();
    if (typeof result === 'function') return 'converter';
    return `${Object.is(result, input) ? 'same ' : ''}${show(result)}`;
  } catch (e) {
    const error = e as Error & { code?: string; path?: unknown };
    return `${error.name}|${error.code}|${JSON.stringify(error.path)}|${error.message}`;
  }
}

interface Compared {
  /** Outcome of the new converter. */
  readonly result: string;
  /** Outcome of the converter of 45654a9, when it differs from the new one. */
  readonly before?: string;
}

/**
 * Converts each value with the new converter and with the converter of 45654a9,
 * as it was and with applied subschemas kept in its cycle guard. The new
 * converter must give the result of the second always (`CONVERT_APPLY_ONCE`),
 * and the result of the first whenever the first applied no subschema twice at
 * a location.
 */
function compare(schema: Schema, values: readonly unknown[], options: () => ConvertOptions = () => ({})): Compared[] {
  let fresh: ReturnType<typeof createConverter> | undefined;
  let once: ReturnType<typeof createConverter> | undefined;
  let old: ReturnType<typeof createConverter> | undefined;
  let reapplied = false;
  const trace: Trace = { reapplied: () => (reapplied = true) };
  const created = outcome(() => (fresh = createConverter(schema, options())), undefined);
  assert.equal(created, outcome(() => (once = legacyCreateConverter(schema, options(), { once: true })), undefined), JSON.stringify(schema));
  assert.equal(created, outcome(() => (old = legacyCreateConverter(schema, options(), trace)), undefined), JSON.stringify(schema));
  if (fresh === undefined || once === undefined || old === undefined) return [{ result: created }];
  return values.map((value) => {
    const label = `${JSON.stringify(schema)} with ${show(value)}`;
    const result = outcome(() => (fresh as (v: unknown) => unknown)(value), value);
    assert.equal(result, outcome(() => (once as (v: unknown) => unknown)(value), value), label);
    reapplied = false;
    const before = outcome(() => (old as (v: unknown) => unknown)(value), value);
    if (!reapplied) assert.equal(result, before, label);
    return before === result ? { result } : { result, before };
  });
}

/** Deterministic pseudo-random numbers (mulberry32). */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OTHER = 'https://ex.test/other.json';

/** Schemas with diamonds and cycles of $ref, conditional applicators, nested values and a loadable document. */
function generate(seed: number): { schema: Schema; other: Schema; values: unknown[] } {
  const r = random(seed);
  const int = (n: number) => Math.floor(r() * n);
  const pick = <T>(list: readonly T[]): T => list[int(list.length)] as T;
  const n = 1 + int(7);
  const types = ['date', 'bigint', 'regexp', 'set', 'map'];
  const ref = (): string => pick([`#/$defs/d${int(n)}`, `#/$defs/d${int(n)}`, `#/$defs/d${int(n)}`, `${OTHER}#/$defs/o${int(2)}`, `#a${int(n)}`]);
  const sub = (depth: number): Record<string, unknown> => {
    const s: Record<string, unknown> = {};
    if (r() < 0.2) s.estype = pick(types);
    if (r() < 0.2) s.type = pick(['string', 'number', 'object', 'array', 'integer']);
    if (r() < 0.35) s.$ref = ref();
    if (depth < 3) {
      if (r() < 0.3) s.allOf = r() < 0.5 ? [{ $ref: ref() }, { $ref: ref() }] : Array.from({ length: 1 + int(3) }, () => sub(depth + 1));
      if (r() < 0.15) s.anyOf = [sub(depth + 1), sub(depth + 1)];
      if (r() < 0.15) s.oneOf = [sub(depth + 1), sub(depth + 1)];
      if (r() < 0.1) {
        s.if = sub(depth + 1);
        if (r() < 0.7) s.then = sub(depth + 1);
        if (r() < 0.7) s.else = sub(depth + 1);
      }
      if (r() < 0.25) s.properties = { p: sub(depth + 1), q: sub(depth + 1) };
      if (r() < 0.1) s.additionalProperties = sub(depth + 1);
      if (r() < 0.15) s.items = sub(depth + 1);
      if (r() < 0.05) s.prefixItems = [sub(depth + 1)];
      if (r() < 0.05) s.contains = sub(depth + 1);
      if (r() < 0.05) s.dependentSchemas = { p: sub(depth + 1) };
    }
    return s;
  };
  const $defs: Record<string, unknown> = {};
  for (let i = 0; i < n; i++) {
    const d = sub(0);
    if (r() < 0.2) d.$anchor = `a${i}`;
    $defs[`d${i}`] = d;
  }
  const schema = { ...sub(0), $defs };
  const other = { $id: OTHER, $defs: { o0: sub(1), o1: { allOf: [{ $ref: '#/$defs/o0' }, { $ref: '#/$defs/o0' }] } } };
  const leaf = (): unknown =>
    pick([iso, 1, 0, -0, 42, '42', 'x', null, true, '/a/g', { $date: iso }, { $bigint: '7' }, { $set: [1, 2] }, { $map: [['k', 1]] }, [1, iso], {}, { p: iso }]);
  const value = (depth: number): unknown => {
    if (depth >= 2 || r() < 0.5) return leaf();
    if (r() < 0.5) return { p: value(depth + 1), q: value(depth + 1) };
    return [value(depth + 1), value(depth + 1)];
  };
  return { schema, other, values: [value(0), value(0), value(0), leaf()] };
}

/** A deterministic validator for the conditional applicators: decides by `type`, else falls back. */
const byType: ValidateHook = (schema, value) => {
  if (typeof schema !== 'object' || schema === null || typeof schema.type !== 'string') return undefined;
  const t = schema.type;
  if (t === 'object') return typeof value === 'object' && value !== null && !Array.isArray(value);
  if (t === 'array') return Array.isArray(value);
  if (t === 'integer') return Number.isInteger(value);
  return typeof value === t;
};

/** A diamond: d_i = allOf of two $ref to d_{i+1}, and `bottom` at the end. */
function diamond(depth: number, bottom: Schema): Record<string, unknown> {
  const $defs: Record<string, unknown> = {};
  for (let i = 0; i < depth; i++) $defs[`d${i}`] = { allOf: [{ $ref: `#/$defs/d${i + 1}` }, { $ref: `#/$defs/d${i + 1}` }] };
  $defs[`d${depth}`] = bottom;
  return { $defs, $ref: '#/$defs/d0' };
}

describe('converter: CONVERT_APPLY_ONCE against the converter of 45654a9', () => {
  test('generated schemas and values (differential)', () => {
    let converted = 0;
    let changed = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const { schema, other, values } = generate(seed);
      const variants: (() => ConvertOptions)[] = [
        () => ({ schemas: [other] }),
        () => ({ schemas: [other], validate: byType }),
        () => ({ load: (uri) => (uri === OTHER ? structuredClone(other) : undefined) }),
      ];
      for (const options of variants) {
        for (const { result, before } of compare(schema, values, options)) {
          if (!result.includes('|')) converted++;
          if (before !== undefined) changed++;
        }
      }
      let compiled: Schema | undefined;
      try {
        compiled = compile(schema);
      } catch {
        compiled = undefined;
      }
      if (compiled !== undefined) compare(compiled, values, () => ({ schemas: [other] }));
    }
    assert.ok(converted > 2000, String(converted));
    assert.ok(changed > 0, 'no generated case applied a subschema twice at a location');
  });

  test('the conversion vectors: only CONVERT_APPLY_ONCE cases change', () => {
    const dir = new URL('../../../conformance/vectors/', import.meta.url);
    let count = 0;
    const changed: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.startsWith('convert') && f.endsWith('.json'))) {
      const { cases } = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as { cases: { name: string; rule: string | string[]; input: { schema: Schema; value: unknown } }[] };
      for (const c of cases) {
        const [{ before }] = compare(c.input.schema, [c.input.value]) as [Compared];
        if (before !== undefined) {
          assert.ok([c.rule].flat().includes('CONVERT_APPLY_ONCE'), c.name);
          changed.push(c.name);
        }
        count++;
      }
    }
    assert.ok(count > 200, String(count));
    assert.ok(changed.length >= 2, changed.join('; '));
  });

  test('the same subschema twice at a location applies once (allOf of A with A)', () => {
    // Applied again, A would get the Date of the first application and choose the regexp branch.
    const A = { anyOf: [{ type: 'string', estype: 'date' }, { type: 'object', estype: 'regexp' }] };
    const D = { if: { type: 'string' }, then: { estype: 'date' }, else: { estype: 'regexp' } };
    for (const [name, def] of [['A', A], ['D', D]] as const) {
      const schema = { allOf: [{ $ref: `#/$defs/${name}` }, { $ref: `#/$defs/${name}` }], $defs: { [name]: def } };
      for (const options of [() => ({}), () => ({ validate: byType })]) {
        const [first] = compare(schema, [iso], options) as [Compared];
        assert.equal(first.result, `Date(${Date.parse(iso)})`);
        assert.match(first.before as string, /CONVERT_FAIL/);
        const [single] = compare({ $ref: `#/$defs/${name}`, $defs: { [name]: def } }, [iso], options) as [Compared];
        assert.equal(single.result, first.result);
      }
    }
  });

  test('$ref cycles, a back edge in a branch never chosen, and loaded documents', () => {
    compare({ $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } }, $ref: '#/$defs/a' }, [{ x: 1 }, 1]);
    const back = diamond(8, { estype: 'date' }) as { $defs: Record<string, unknown> };
    back.$defs.d4 = { allOf: [{ $ref: '#/$defs/d5' }, { $ref: '#/$defs/d5' }], anyOf: [{ type: 'null', $ref: '#/$defs/d0' }] };
    compare(back, [iso, { $date: iso }], () => ({ validate: byType }));
    const remote = diamond(10, { estype: 'bigint' }) as { $defs: Record<string, unknown> };
    const doc = { $id: OTHER, ...remote };
    compare({ properties: { p: { $ref: OTHER }, q: { items: { $ref: OTHER } } } }, [{ p: 5, q: [1, '2'] }], () => ({ load: (uri) => (uri === OTHER ? structuredClone(doc) : undefined) }));
  });
});

describe('converter: diamonds of allOf/$ref', () => {
  test('31 levels convert at once (X-896f1e7c1c)', () => {
    const start = performance.now();
    assert.equal(createConverter(diamond(31, {}))(1), 1);
    const date = createConverter(diamond(31, { estype: 'date' }));
    for (const value of [iso, { $date: iso }]) {
      const out = date(value);
      assert.ok(out instanceof Date && out.toISOString() === iso);
    }
    const { $defs } = diamond(31, { estype: 'bigint' });
    assert.deepEqual(createConverter({ $defs, properties: { at: { $ref: '#/$defs/d0' } } })({ at: '12' }), { at: 12n });
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 2000, `${Math.round(elapsed)} ms`);
  });

  test('31 levels with a $ref back to the top in a branch never chosen', () => {
    const back = diamond(31, { estype: 'date' }) as { $defs: Record<string, unknown> };
    back.$defs.d15 = { allOf: [{ $ref: '#/$defs/d16' }, { $ref: '#/$defs/d16' }], anyOf: [{ type: 'null', $ref: '#/$defs/d0' }] };
    const start = performance.now();
    for (const validate of [undefined, byType]) {
      const out = createConverter(back, { validate })(iso);
      assert.ok(out instanceof Date && out.toISOString() === iso);
    }
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 2000, `${Math.round(elapsed)} ms`);
  });

  test('a small diamond gives the result of the converter of 45654a9', () => {
    for (const bottom of [{}, { estype: 'date' }, { estype: 'set', items: { estype: 'bigint' } }]) {
      for (const { before } of compare(diamond(6, bottom), [1, iso, { $date: iso }, [1, '2'], { $set: ['3'] }])) assert.equal(before, undefined);
    }
  });
});
