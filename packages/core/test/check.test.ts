// checkSchema with memoized walks (F-4c90918dc0, X-55886e1cac): the same answers as the
// walks of commit 45654a9 (test/legacy/check.ts) for every schema, in linear time.
import { readdirSync, readFileSync } from 'node:fs';
import { DEFINITIONS_ID, EstypeError, checkSchema, type Schema } from '@estype/core';
import { assert, harness } from '../../../test-support/harness.ts';
import { checkSchema as legacyCheckSchema } from './legacy/check.ts';

const { describe, test } = harness(import.meta.url);

/** What a call did: `ok`, or the class, code, path and message of the error. */
function outcome(fn: () => void): string {
  try {
    fn();
    return 'ok';
  } catch (e) {
    if (e instanceof EstypeError) return JSON.stringify({ code: e.code, path: e.path, message: e.message });
    return `${(e as Error).name}: ${(e as Error).message}`;
  }
}

function same(schema: Schema, schemas?: Schema[]): string {
  const options = schemas === undefined ? undefined : { schemas };
  const expected = outcome(() => legacyCheckSchema(schema, options));
  assert.equal(outcome(() => checkSchema(schema, options)), expected, JSON.stringify(schema));
  return expected;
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

const DEFS = `${DEFINITIONS_ID}#/$defs/`;

/** A schema with $defs, $ref chains and cycles, allOf groups, anchors, embedded $id and refs into unknown keywords. */
function generate(seed: number): { schema: Schema; schemas: Schema[] | undefined } {
  const r = random(seed);
  const int = (n: number) => Math.floor(r() * n);
  const pick = <T>(list: readonly T[]): T => list[int(list.length)] as T;
  const n = 1 + int(8);
  const types = ['date', 'date', 'bigint', 'bigint', 'regexp', 'set', 'nope', 'undefined'];
  const ref = (): string =>
    pick([
      `#/$defs/d${int(n)}`,
      `#/$defs/d${int(n)}`,
      `#/$defs/d${int(n)}`,
      `#a${int(n)}`,
      `${DEFS}${pick(['date', 'bigint', 'nope'])}`,
      `#/$defs/d${int(n)}/x/y`,
      `#/$defs/d${int(n)}/allOf/0`,
      `https://ex.test/e${int(n)}`,
      `e${int(n)}`,
      `https://ex.test/other.json#/$defs/o${int(3)}`,
      '#/nope',
      '#',
    ]);
  const sub = (depth: number): Record<string, unknown> => {
    const s: Record<string, unknown> = {};
    if (r() < 0.25) s.estype = pick(types);
    if (r() < 0.55) s.$ref = ref();
    if (depth < 3 && r() < 0.4) s.allOf = Array.from({ length: int(4) }, () => (r() < 0.15 ? true : sub(depth + 1)));
    if (depth < 3 && r() < 0.15) s.anyOf = [sub(depth + 1)];
    if (depth < 3 && r() < 0.2) s.x = { y: sub(depth + 1) };
    if (depth < 3 && r() < 0.15) s.properties = { p: sub(depth + 1) };
    return s;
  };
  const $defs: Record<string, unknown> = {};
  for (let i = 0; i < n; i++) {
    const d = sub(0);
    if (r() < 0.3) d.$anchor = `a${i}`;
    if (r() < 0.2) d.$id = `https://ex.test/e${i}`;
    $defs[`d${i}`] = d;
  }
  const schema = { ...sub(0), $defs };
  const schemas = r() < 0.4 ? [{ $id: 'https://ex.test/other.json', $defs: { o0: sub(1), o1: sub(1), o2: sub(1) } }] : undefined;
  return { schema, schemas };
}

function* objects(value: unknown): Generator<Record<string, unknown>> {
  if (Array.isArray(value)) for (const v of value) yield* objects(v);
  else if (value !== null && typeof value === 'object') {
    yield value as Record<string, unknown>;
    for (const v of Object.values(value)) yield* objects(v);
  }
}

describe('checkSchema: same answers as the walks of 45654a9', () => {
  test('generated schemas (differential)', () => {
    const counts = new Map<string, number>();
    for (let seed = 1; seed <= 4000; seed++) {
      const { schema, schemas } = generate(seed);
      const result = same(schema, schemas);
      const kind = result === 'ok' ? 'ok' : (JSON.parse(result) as { code: string }).code;
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    // The generator reaches every outcome.
    for (const kind of ['ok', 'ESTYPE_SUBSCHEMA', 'ESTYPE_CONFLICT', 'ESTYPE_KEYWORD', 'ESTYPE_EXCLUDED']) assert.ok((counts.get(kind) ?? 0) > 50, `${kind}: ${counts.get(kind)}`);
  });

  test('every object in the conformance vectors, as a schema', () => {
    const dir = new URL('../../../conformance/vectors/', import.meta.url);
    let count = 0;
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      const vectors = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as unknown;
      for (const object of objects(vectors)) {
        same(object);
        count++;
      }
    }
    assert.ok(count > 1000, String(count));
  });

  test('a cycle with two estype values: ESTYPE_CONFLICT at the same path and message', () => {
    const schema = { $defs: { a: { estype: 'date', allOf: [{ $ref: '#/$defs/b' }] }, b: { estype: 'bigint', allOf: [{ $ref: '#/$defs/a' }] } } };
    const e = JSON.parse(same(schema)) as { code: string; path: unknown[]; message: string };
    assert.equal(e.code, 'ESTYPE_CONFLICT');
    assert.deepEqual(e.path, ['$defs', 'a']);
    assert.equal(e.message, 'different estype values apply to the same value: "date", "bigint"');
    const loop = { $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } }, properties: { p: { estype: 'date', $ref: '#/$defs/a' } } };
    assert.equal(same(loop), 'ok');
  });

  test('ESTYPE_SUBSCHEMA through a $ref chain that ends in the definitions document', () => {
    const schema = { $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/c' }, c: { $ref: `${DEFS}date` } }, properties: { p: { estype: 'date', $ref: '#/$defs/a' }, q: { estype: 'date', $ref: '#/$defs/b' } } };
    const e = JSON.parse(same(schema)) as { code: string; path: unknown[] };
    assert.equal(e.code, 'ESTYPE_SUBSCHEMA');
    assert.deepEqual(e.path, ['properties', 'p']);
  });

  test('an object reached with two base URIs (shared in code) gets the answer of the plain walks', () => {
    // `shared` is not a subschema position of either document: each $ref reaches it with the base
    // URI of its own document, where `#/$defs/t` means different subschemas.
    const shared = { allOf: [{ $ref: '#/$defs/t' }] };
    const a = { $id: 'https://a.test/a', $defs: { t: { estype: 'date' } }, x: shared };
    const b = { $id: 'https://b.test/b', $defs: { t: { estype: 'bigint' } }, x: shared };
    for (const schema of [
      { allOf: [{ $ref: 'https://a.test/a#/x' }, { $ref: 'https://b.test/b#/x' }] },
      { allOf: [{ $ref: 'https://b.test/b#/x' }, { $ref: 'https://a.test/a#/x' }] },
      { properties: { p: { $ref: 'https://a.test/a#/x' }, q: { $ref: 'https://b.test/b#/x' } } },
      { properties: { p: { estype: 'date', $ref: 'https://a.test/a#/x/allOf/0' }, q: { estype: 'date', $ref: 'https://b.test/b#/x/allOf/0' } } },
    ]) {
      same(schema, [a, b]);
    }
    // Each subschema starts a new walk, so `shared` counts with the base URI of each $ref.
    const e = JSON.parse(same({ properties: { p: { $ref: 'https://a.test/a#/x' }, q: { estype: 'date', $ref: 'https://b.test/b#/x' } } }, [a, b])) as { code: string; path: unknown[] };
    assert.deepEqual([e.code, e.path], ['ESTYPE_CONFLICT', ['properties', 'q']]);
    const only = { $ref: '#/$defs/t' };
    const c = { $id: 'https://c.test/c', $defs: { t: { estype: 'date' } }, y: only };
    const d = { $id: 'https://d.test/d', $defs: { t: {} }, y: only };
    const f = JSON.parse(same({ properties: { p: { estype: 'date', $ref: 'https://d.test/d#/y' }, q: { estype: 'date', $ref: 'https://c.test/c#/y' } } }, [c, d])) as { code: string; path: unknown[] };
    assert.deepEqual([f.code, f.path], ['ESTYPE_SUBSCHEMA', ['properties', 'q']]);
    // Within one walk, the plain walks mark `shared` as seen by its object, so the second base URI is not followed.
    assert.equal(same({ allOf: [{ $ref: 'https://a.test/a#/x' }, { $ref: 'https://b.test/b#/x' }] }, [a, b]), 'ok');
  });
});

describe('checkSchema: work grows linearly', () => {
  const quick = (limitMs: number, fn: () => void): void => {
    const start = performance.now();
    fn();
    const elapsed = performance.now() - start;
    assert.ok(elapsed < limitMs, `${Math.round(elapsed)} ms`);
  };

  test('many $ref to one large allOf group (F-4c90918dc0)', () => {
    const size = 40000;
    const $defs: Record<string, unknown> = { h: { allOf: Array.from({ length: size }, () => ({})) } };
    for (let i = 0; i < size; i++) $defs[`n${i}`] = { $ref: '#/$defs/h' };
    quick(3000, () => checkSchema({ $defs }));
    // With a conflict at the end of the group, the first subschema in pre-order fails.
    ($defs.h as { allOf: unknown[] }).allOf.push({ estype: 'date' }, { estype: 'bigint' });
    quick(3000, () => {
      const e = JSON.parse(outcome(() => checkSchema({ $defs }))) as { code: string; path: unknown[]; message: string };
      assert.equal(e.code, 'ESTYPE_CONFLICT');
      assert.deepEqual(e.path, ['$defs', 'h']);
      assert.equal(e.message, 'different estype values apply to the same value: "date", "bigint"');
    });
  });

  test('many estype with $ref to one long $ref chain (X-55886e1cac)', () => {
    const size = 20000;
    const $defs: Record<string, unknown> = {};
    for (let i = 0; i < size; i++) $defs[`a${i}`] = { $ref: `#/$defs/a${i + 1}` };
    $defs[`a${size}`] = {};
    for (let i = 0; i < size; i++) $defs[`b${i}`] = { estype: 'bigint', $ref: '#/$defs/a0' };
    quick(3000, () => checkSchema({ $defs }));
    // The chain ends in the definitions document: the first of them fails.
    $defs[`a${size}`] = { $ref: `${DEFS}date` };
    quick(3000, () => {
      const e = JSON.parse(outcome(() => checkSchema({ $defs }))) as { code: string; path: unknown[] };
      assert.equal(e.code, 'ESTYPE_SUBSCHEMA');
      assert.deepEqual(e.path, ['$defs', 'b0']);
    });
  });
});
