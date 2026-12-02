import { EstypeError, compile, definitionRef } from '@estype/core';
import { Rel } from '@ecson/core';
import { assert, harness } from '../../../test-support/harness.ts';
import { EcsonError, conformance, convert, createConverter } from '../src/convert/index.ts';

const { describe, test } = harness(import.meta.url);

function fail(fn: () => unknown): EstypeError {
  try {
    fn();
  } catch (e) {
    if (e instanceof EstypeError) return e;
    throw e;
  }
  throw new Error('expected EstypeError');
}

const iso = '2024-01-15T00:00:00.000Z';

describe('convert', () => {
  test('example of section 4: ECSON and plain forms', () => {
    const schema = { properties: { total: { estype: 'bigint' } } };
    assert.deepEqual(convert(schema, { total: 42 }), { total: 42n });
    assert.deepEqual(convert(schema, { total: { $bigint: '42' } }), { total: 42n });
    assert.deepEqual(convert(compile(schema), { total: 42 }), { total: 42n });
    assert.deepEqual(convert(compile(schema), { total: { $bigint: '42' } }), { total: 42n });
  });

  test('CONVERT_FORM_PER_FIELD: each field in its own form, in one document', () => {
    const schema = { properties: { createdAt: { estype: 'date' }, paidAt: { estype: 'date' }, ids: { items: { estype: 'bigint' } } } };
    const value = { createdAt: { $date: '2026-11-27T10:00:00.000Z' }, paidAt: '2026-11-27T11:00:00.000Z', ids: [{ $bigint: '1' }, 2, '3'] };
    const expected = { createdAt: new Date('2026-11-27T10:00:00.000Z'), paidAt: new Date('2026-11-27T11:00:00.000Z'), ids: [1n, 2n, 3n] };
    assert.deepEqual(convert(schema, value), expected);
    assert.deepEqual(convert(compile(schema), value), expected);
  });

  test('CONVERT_MALFORMED_ECSON: EcsonError TYPEDEF_VALIDATE with the path of the value', () => {
    const schema = { properties: { createdAt: { estype: 'date' }, list: { items: { estype: 'date' } } } };
    for (const s of [schema, compile(schema)]) {
      let error: unknown;
      try {
        convert(s, { createdAt: { $date: 'yesterday' } });
      } catch (e) {
        error = e;
      }
      assert.ok(error instanceof EcsonError);
      assert.equal(error.code, 'TYPEDEF_VALIDATE');
      assert.deepEqual(error.path, ['createdAt']);
      try {
        convert(s, { list: [iso, { $date: 'bad' }] });
      } catch (e) {
        error = e;
      }
      assert.deepEqual((error as EcsonError).path, ['list', 1]);
    }
    // The same field in the plain form: CONVERT_FAIL.
    assert.deepEqual(fail(() => convert(schema, { createdAt: 'yesterday' })).path, ['createdAt']);
  });

  test('fields without estype and $ keys stay as they are; input is not changed', () => {
    const schema = { type: 'object', properties: { at: { estype: 'date' }, meta: { type: 'object' } } };
    const input = { at: iso, meta: { $date: 'x', $ref: 1 }, other: { $bigint: '1' } };
    const copy = structuredClone(input);
    const out = convert(schema, input) as Record<string, unknown>;
    assert.deepEqual(input, copy);
    assert.deepEqual(out.at, new Date(iso));
    assert.equal(out.meta, input.meta);
    assert.equal(out.other, input.other);
  });

  test('nested: set of dates in the plain form, raw and compiled', () => {
    const schema = { properties: { days: { estype: 'set', items: { estype: 'date' } } } };
    for (const s of [schema, compile(schema)]) {
      assert.deepEqual(convert(s, { days: [iso] }), { days: new Set([new Date(iso)]) });
      assert.deepEqual(convert(s, { days: { $set: [{ $date: iso }] } }), { days: new Set([new Date(iso)]) });
    }
  });

  test('CONVERT_NESTED: nested schemas apply to the members of the ECSON form, raw and compiled', () => {
    const schema = { properties: { days: { estype: 'set', items: { estype: 'date' } } } };
    for (const s of [schema, compile(schema)]) {
      assert.deepEqual(convert(s, { days: { $set: [iso] } }), { days: new Set([new Date(iso)]) });
      const e = fail(() => convert(s, { days: { $set: [iso, 'yesterday'] } }));
      assert.equal(e.code, 'CONVERT_FAIL');
      assert.deepEqual(e.path, ['days', '$set', 1]);
      assert.equal(e.pointer, '/days/$set/1');
    }
  });

  test('CONVERT_NESTED: value schema of a map, ECSON and plain forms', () => {
    const schema = { properties: { m: { estype: 'map', type: 'array', items: { prefixItems: [{ type: 'string' }, { estype: 'bigint' }] } } } };
    const expected = { m: new Map([['a', 1n]]) };
    assert.deepEqual(convert(schema, { m: [['a', 1]] }), expected);
    assert.deepEqual(convert(schema, { m: { $map: [['a', 1]] } }), expected);
    assert.deepEqual(convert(schema, { m: { $map: [['a', { $bigint: '1' }]] } }), expected);
    const e = fail(() => convert(schema, { m: { $map: [['a', 1.5]] } }));
    assert.deepEqual(e.path, ['m', '$map', 0, 1]);
  });

  test('CONVERT_NESTED: the input and its members are not changed', () => {
    const schema = { properties: { days: { estype: 'set', items: { estype: 'date' } } } };
    const input = { days: { $set: [iso] } };
    const copy = structuredClone(input);
    convert(schema, input);
    assert.deepEqual(input, copy);
  });

  test('arrays, prefixItems, patternProperties, additionalProperties', () => {
    const schema = {
      prefixItems: [{ estype: 'bigint' }],
      items: { estype: 'date' },
    };
    assert.deepEqual(convert(schema, [1, iso, iso]), [1n, new Date(iso), new Date(iso)]);
    const obj = { properties: { a: { estype: 'bigint' } }, patternProperties: { '^d_': { estype: 'date' } }, additionalProperties: { estype: 'number' } };
    assert.deepEqual(convert(obj, { a: 1, d_x: iso, z: 'NaN' }), { a: 1n, d_x: new Date(iso), z: NaN });
  });

  test('DEFS_EQUIVALENT: $ref to the definitions document', () => {
    const schema = { properties: { at: { $ref: definitionRef('date') }, n: { $ref: definitionRef('bigint') } } };
    assert.deepEqual(convert(schema, { at: iso, n: { $bigint: '7' } }), { at: new Date(iso), n: 7n });
  });

  test('local $ref, $defs, $anchor and recursion', () => {
    const schema = {
      $defs: { node: { $anchor: 'node', properties: { at: { estype: 'date' }, children: { items: { $ref: '#node' } } } } },
      $ref: '#/$defs/node',
    };
    const out = convert(schema, { at: iso, children: [{ at: iso, children: [] }] });
    assert.deepEqual(out, { at: new Date(iso), children: [{ at: new Date(iso), children: [] }] });
  });

  test('$ref cycles without data descent terminate', () => {
    const schema = { $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } }, $ref: '#/$defs/a' };
    assert.deepEqual(convert(schema, { x: 1 }), { x: 1 });
  });

  test('null is never converted (nullable fields)', () => {
    const schema = { properties: { at: { estype: 'date', type: ['string', 'null'] } } };
    assert.deepEqual(convert(schema, { at: null }), { at: null });
    assert.deepEqual(convert(compile(schema), { at: null }), { at: null });
  });

  test('anyOf, oneOf and if/then/else without a validator', () => {
    const nullable = { properties: { at: { anyOf: [{ estype: 'date' }, { type: 'null' }] } } };
    assert.deepEqual(convert(nullable, { at: iso }), { at: new Date(iso) });
    assert.deepEqual(convert(nullable, { at: null }), { at: null });
    const tagged = {
      oneOf: [
        { properties: { kind: { const: 'a' }, v: { estype: 'date' } }, required: ['kind'] },
        { properties: { kind: { const: 'b' }, v: { estype: 'bigint' } }, required: ['kind'] },
      ],
    };
    assert.deepEqual(convert(tagged, { kind: 'b', v: 3 }), { kind: 'b', v: 3n });
    assert.deepEqual(convert(tagged, { kind: 'a', v: iso }), { kind: 'a', v: new Date(iso) });
    const cond = { if: { properties: { big: { const: true } } }, then: { properties: { v: { estype: 'bigint' } } }, else: { properties: { v: { estype: 'number' } } } };
    assert.deepEqual(convert(cond, { big: true, v: 3 }), { big: true, v: 3n });
    assert.deepEqual(convert(cond, { big: false, v: 3 }), { big: false, v: 3 });
  });

  test('conditional applicators follow the validate hook when given', () => {
    const schema = { anyOf: [{ estype: 'bigint', type: 'integer', minimum: 10 }, { type: 'integer' }] };
    const seen: string[] = [];
    const validate = (s: unknown, v: unknown, loc: { pointer: string } | undefined): boolean => {
      seen.push(loc?.pointer ?? '?');
      return typeof v === 'number' && (s as { minimum?: number }).minimum !== undefined ? v >= 10 : typeof v === 'number';
    };
    assert.equal(convert(schema, 3, { validate }), 3);
    assert.equal(convert(schema, 30, { validate }), 30n);
    assert.ok(seen.includes('/anyOf/0'));
  });

  test('CONVERT_FAIL with the path of the value', () => {
    let e = fail(() => convert({ properties: { at: { estype: 'date' } } }, { at: 'not a date' }));
    assert.equal(e.code, 'CONVERT_FAIL');
    assert.deepEqual(e.path, ['at']);
    e = fail(() => convert({ properties: { list: { items: { estype: 'bigint' } } } }, { list: [1, 1.5] }));
    assert.deepEqual(e.path, ['list', 1]);
  });

  test('CONVERT_PATH_POINTER: pointer of CONVERT_FAIL', () => {
    assert.equal(fail(() => convert({ properties: { 'a/b': { items: { estype: 'bigint' } } } }, { 'a/b': [1, 'x'] })).pointer, '/a~1b/1');
    assert.equal(fail(() => convert({ estype: 'date' }, true)).pointer, '');
  });

  test('ESTYPE_CONFLICT and other invalid estype values fail when the converter is created', () => {
    let e = fail(() => createConverter({ properties: { a: { allOf: [{ estype: 'date' }, { estype: 'bigint' }] } } }));
    assert.equal(e.code, 'ESTYPE_CONFLICT');
    assert.deepEqual(e.path, ['properties', 'a']);
    e = fail(() => createConverter({ allOf: [{ $ref: 'https://example.com/n' }, { estype: 'date' }] }, { schemas: [{ $id: 'https://example.com/n', estype: 'bigint' }] }));
    assert.equal(e.code, 'ESTYPE_CONFLICT');
    assert.equal(fail(() => createConverter({ items: { estype: 'money' } })).code, 'ESTYPE_KEYWORD');
    assert.equal(fail(() => createConverter({ estype: 'date', $ref: definitionRef('date') })).code, 'ESTYPE_SUBSCHEMA');
    assert.deepEqual(convert({ anyOf: [{ estype: 'date', type: 'string' }, { estype: 'bigint', type: 'integer' }] }, 5), 5n);
  });

  test('CONVERT_REF: $ref to a local subschema with estype, chains and anchors, both forms', () => {
    const schema = { $defs: { at: { estype: 'date' }, alias: { $ref: '#/$defs/at' }, n: { $anchor: 'n', estype: 'bigint' } }, properties: { a: { $ref: '#/$defs/alias' }, n: { $ref: '#n' } } };
    assert.deepEqual(convert(schema, { a: iso, n: '7' }), { a: new Date(iso), n: 7n });
    assert.deepEqual(convert(schema, { a: { $date: iso }, n: { $bigint: '7' } }), { a: new Date(iso), n: 7n });
    assert.deepEqual(convert(compile(schema), { a: iso, n: 7 }), { a: new Date(iso), n: 7n });
  });

  test('REF_UNRESOLVED for references to unknown documents', () => {
    assert.equal(fail(() => convert({ $ref: 'https://example.com/x' }, 1)).code, 'REF_UNRESOLVED');
  });

  test('extra documents through options.schemas', () => {
    const other = { $id: 'https://example.com/money', properties: { at: { estype: 'date' } } };
    assert.deepEqual(convert({ $ref: 'https://example.com/money' }, { at: iso }, { schemas: [other] }), { at: new Date(iso) });
  });

  test('options.load fetches documents that are not indexed', () => {
    const other = { properties: { at: { estype: 'date' } } };
    const asked: string[] = [];
    const load = (uri: string) => (asked.push(uri), uri === 'https://example.com/other' ? other : undefined);
    assert.deepEqual(convert({ $ref: 'https://example.com/other#' }, { at: iso }, { load }), { at: new Date(iso) });
    assert.deepEqual(asked, ['https://example.com/other']);
    assert.equal(fail(() => convert({ $ref: 'https://example.com/none' }, 1, { load })).code, 'REF_UNRESOLVED');
  });

  test('createConverter reuses the index', () => {
    const toNative = createConverter({ items: { estype: 'bigint' } });
    assert.deepEqual(toNative([1, 2]), [1n, 2n]);
    assert.deepEqual(toNative([3]), [3n]);
  });

  test('__proto__ keys stay own properties', () => {
    const input = JSON.parse('{"__proto__": {"at": "x"}, "at": "2024-01-15T00:00:00.000Z"}') as object;
    const out = convert({ properties: { at: { estype: 'date' } } }, input) as Record<string, unknown>;
    assert.ok(Object.hasOwn(out, '__proto__'));
    assert.equal(Object.getPrototypeOf(out), Object.prototype);
    assert.deepEqual(out.at, new Date(iso));
  });

  test('CONFORMANCE_DECLARE: Converter', () => {
    assert.equal(conformance.level, 'Converter');
    assert.ok(conformance.types.includes('date'));
    assert.ok(!conformance.types.includes('oid'));
    // The default codec of @ecson/core has the References and Error sets.
    assert.ok(conformance.types.includes('rel') && conformance.types.includes('error'));
  });

  test('rel and error convert with the default codec (References and Error sets of @ecson/core)', () => {
    const schema = { properties: { r: { estype: 'rel' }, e: { estype: 'error' } } };
    for (const input of [
      { r: 'https://example.com/users/1', e: { name: 'TypeError', message: 'bad' } },
      { r: { $rel: 'https://example.com/users/1' }, e: { $error: { name: 'TypeError', message: 'bad' } } },
    ]) {
      const out = convert(schema, input) as { r: Rel; e: Error };
      assert.ok(out.r instanceof Rel);
      assert.equal(out.r.value, 'https://example.com/users/1');
      assert.ok(out.e instanceof TypeError);
      assert.equal(out.e.message, 'bad');
    }
  });

  test('values already native (read by an ECSON decoder) are checked against the type', () => {
    const schema = { properties: { total: { estype: 'bigint' }, tags: { estype: 'set', items: { estype: 'date' } } } };
    const tags = new Set([new Date(iso)]);
    const out = convert(schema, { total: 42n, tags }) as Record<string, unknown>;
    assert.equal(out.total, 42n);
    assert.equal(out.tags, tags);
    // CONVERT_NESTED: members of a native Set are converted too, in a new Set.
    const raw = new Set([iso]);
    const converted = convert(schema, { tags: raw }) as Record<string, unknown>;
    assert.deepEqual(converted.tags, new Set([new Date(iso)]));
    assert.deepEqual(raw, new Set([iso]));
    assert.deepEqual(fail(() => convert(schema, { tags: new Set(['x']) })).path, ['tags', 0]);
    const e = fail(() => convert(schema, { total: new Date(0) }));
    assert.equal(e.code, 'CONVERT_FAIL');
    assert.deepEqual(e.path, ['total']);
  });
});
