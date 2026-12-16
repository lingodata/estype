import { EstypeError, DIALECT_URI, definitionRef } from '@estype/core';
import { Ajv } from 'ajv';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { assert, harness } from '../../../test-support/harness.ts';
import estypeDefault, { estype, validateAndConvert } from '../src/index.ts';

const { describe, test } = harness(import.meta.url);

const iso = '2024-01-15T00:00:00.000Z';
const make = (opts: Record<string, unknown> = {}) => estype(new Ajv2020({ strict: true, strictTypes: false, ...opts }));

function fail(fn: () => unknown): EstypeError {
  try {
    fn();
  } catch (e) {
    if (e instanceof EstypeError) return e;
    throw e;
  }
  throw new Error('expected EstypeError');
}

describe('estype plugin', () => {
  test('ajv.compile accepts the ECSON form and the declared plain form', () => {
    const ajv = make();
    const validate = ajv.compile({ type: 'object', properties: { at: { type: 'string', format: 'date-time', estype: 'date' } } });
    assert.equal(validate({ at: iso }), true);
    assert.equal(validate({ at: { $date: iso } }), true);
    assert.equal(validate({ at: 1 }), false);
    assert.equal(validate({ at: { $date: iso, x: 1 } }), false);
    assert.equal(validate({ at: { $instant: iso } }), false);
  });

  test('default export is the plugin', () => {
    assert.equal(estypeDefault, estype);
  });

  test('declared keywords narrow only the plain form', () => {
    const validate = make().compile({ estype: 'bigint', type: 'integer', minimum: 0 });
    assert.equal(validate(5), true);
    assert.equal(validate(-5), false);
    assert.equal(validate({ $bigint: '-5' }), true);
  });

  test('the original schema is not changed and compile is cached', () => {
    const ajv = make();
    const schema = { properties: { n: { estype: 'bigint' } } };
    const copy = structuredClone(schema);
    const a = ajv.compile(schema);
    assert.equal(ajv.compile(schema), a);
    assert.deepEqual(schema, copy);
  });

  test('addSchema, getSchema, validate and removeSchema', () => {
    const ajv = make();
    const schema = { $id: 'https://example.com/order', properties: { total: { estype: 'bigint' } } };
    ajv.addSchema(schema);
    assert.equal(ajv.validate('https://example.com/order', { total: { $bigint: '1' } }), true);
    assert.equal(ajv.getSchema('https://example.com/order')?.({ total: 'x' }), false);
    assert.equal(ajv.validate({ items: { estype: 'set' } }, [[1], { $set: [] }]), true);
    ajv.removeSchema(schema);
    assert.equal(ajv.getSchema('https://example.com/order'), undefined);
  });

  test('DEFS_EQUIVALENT: the definitions document is loaded', () => {
    const validate = make().compile({ properties: { at: { $ref: definitionRef('date') } } });
    assert.equal(validate({ at: iso }), true);
    assert.equal(validate({ at: { $date: iso } }), true);
    assert.equal(validate({ at: 5 }), false);
  });

  test('schema errors are EstypeError', () => {
    const ajv = make();
    assert.equal(fail(() => ajv.compile({ estype: '$date' })).code, 'ESTYPE_KEYWORD');
    assert.equal(fail(() => ajv.compile({ estype: 'class' })).code, 'ESTYPE_EXCLUDED');
    assert.equal(fail(() => ajv.compile({ estype: 'acme.money' })).code, 'COMPILE_NO_DEFAULT');
    assert.equal(fail(() => ajv.compile({ estype: 'date', $ref: definitionRef('date') })).code, 'ESTYPE_SUBSCHEMA');
    assert.equal(fail(() => ajv.compile({ allOf: [{ estype: 'date' }, { estype: 'bigint' }] })).code, 'ESTYPE_CONFLICT');
  });

  test('dialect meta-schema checks estype in nested subschemas', () => {
    const ajv = make();
    assert.equal(ajv.validateSchema({ $schema: DIALECT_URI, properties: { a: { estype: 'date' } } }), true);
    assert.equal(ajv.validateSchema({ $schema: DIALECT_URI, properties: { a: { estype: 5 } } }), false);
    assert.equal(ajv.validateSchema({ $schema: DIALECT_URI, items: { estype: 'class' } }), false);
    const validate = ajv.compile({ $schema: DIALECT_URI, properties: { a: { estype: 'date' } } });
    assert.equal(validate({ a: { $date: iso } }), true);
  });

  test('compileAsync compiles schemas loaded for $ref', async () => {
    const remote = { $id: 'https://example.com/remote', type: 'string', format: 'date-time', estype: 'date' };
    const ajv = make({ loadSchema: async (uri: string) => (uri === remote.$id ? remote : {}) });
    const validate = await ajv.compileAsync({ properties: { at: { $ref: 'https://example.com/remote' } } });
    assert.equal(validate({ at: { $date: iso } }), true);
    assert.equal(validate({ at: iso }), true);
    assert.equal(validate({ at: 1 }), false);
  });

  test('addSchema with an array, removeSchema by $id', () => {
    const ajv = make();
    ajv.addSchema([{ $id: 'https://example.com/a', estype: 'date' }, { $id: 'https://example.com/b', estype: 'bigint' }]);
    assert.equal(ajv.validate('https://example.com/a', { $date: iso }), true);
    assert.equal(ajv.validate('https://example.com/b', 1), true);
    ajv.removeSchema('https://example.com/a');
    assert.equal(ajv.getSchema('https://example.com/a'), undefined);
  });

  test('applying the plugin twice is harmless', () => {
    const ajv = make();
    estype(ajv);
    assert.equal(ajv.compile({ estype: 'date' })(iso), true);
  });

  test('works with the default (draft-07) Ajv class', () => {
    const ajv = estype(new Ajv({ strict: false }));
    const validate = ajv.compile({ properties: { at: { estype: 'date' }, d: { $ref: definitionRef('plaindate') } } });
    assert.equal(validate({ at: { $date: iso }, d: '2024-01-15' }), true);
    assert.equal(validate({ at: 1 }), false);
  });

  test('formats option: false keeps Ajv strict about unknown formats', () => {
    const ajv = estype(new Ajv2020({ strict: true }), { formats: false });
    assert.throws(() => ajv.compile({ estype: 'date' }), /unknown format/);
  });
});

describe('validateAndConvert', () => {
  test('valid data is converted', () => {
    const ajv = make();
    const schema = { type: 'object', properties: { total: { estype: 'bigint' }, at: { $ref: definitionRef('date') } } };
    const result = validateAndConvert(ajv, schema, { total: 42, at: { $date: iso } });
    assert.equal(result.valid, true);
    assert.deepEqual(result.value, { total: 42n, at: new Date(iso) });
    assert.deepEqual(validateAndConvert(ajv, schema, { total: { $bigint: '42' } }).value, { total: 42n });
  });

  test('invalid data returns the Ajv errors', () => {
    const result = validateAndConvert(make(), { properties: { total: { estype: 'bigint' } } }, { total: 'x' });
    assert.equal(result.valid, false);
    assert.ok((result.errors?.length ?? 0) > 0);
    assert.equal(result.value, undefined);
  });

  test('CONVERT_NESTED: items apply to the members of the ECSON form of a set', () => {
    const schema = { properties: { days: { estype: 'set', type: 'array', items: { estype: 'date' } } } };
    assert.deepEqual(validateAndConvert(make(), schema, { days: { $set: [iso] } }).value, { days: new Set([new Date(iso)]) });
    const result = validateAndConvert(make(), schema, { days: { $set: [iso, 'yesterday'] } });
    assert.equal(result.valid, false);
    assert.equal(result.errors?.[0]?.instancePath, '/days/$set/1');
    assert.equal(result.errors?.[0]?.params.rule, 'CONVERT_FAIL');
  });

  test('CONVERT_FAIL is reported as not valid, with the path of the value', () => {
    const result = validateAndConvert(make(), { properties: { list: { items: { estype: 'date' } } } }, { list: [iso, 'yesterday'] });
    assert.equal(result.valid, false);
    assert.equal(result.errors?.[0]?.instancePath, '/list/1');
    assert.equal(result.errors?.[0]?.keyword, 'estype');
    assert.equal(result.errors?.[0]?.params.rule, 'CONVERT_FAIL');
  });

  test('CONVERT_MALFORMED_ECSON: a malformed ECSON form is not valid, TYPEDEF_VALIDATE at the path of the value', () => {
    const ecson = validateAndConvert(make(), { properties: { n: { estype: 'bigint' } } }, { n: { $bigint: '1.5' } });
    assert.equal(ecson.valid, false);
    assert.equal(ecson.errors?.[0]?.instancePath, '/n');
    // CONVERT_PATH_POINTER: instancePath is a JSON Pointer for TYPEDEF_VALIDATE too.
    const escaped = validateAndConvert(make(), { properties: { 'a/b': { estype: 'bigint' } } }, { 'a/b': { $bigint: '1.5' } });
    assert.equal(escaped.errors?.[0]?.instancePath, '/a~1b');
    assert.equal(ecson.errors?.[0]?.keyword, 'estype');
    assert.equal(ecson.errors?.[0]?.params.rule, 'TYPEDEF_VALIDATE');
    assert.equal(ecson.errors?.[0]?.params.ecsonRule, 'TYPE_BIGINT');
  });

  test('conditional applicators are decided by Ajv', () => {
    // Without validation, minimum would be ignored and 3 would become 3n.
    const schema = { oneOf: [{ estype: 'bigint', type: 'integer', minimum: 10 }, { type: 'integer', maximum: 9 }] };
    const ajv = make();
    assert.equal(validateAndConvert(ajv, schema, 3).value, 3);
    assert.equal(validateAndConvert(ajv, schema, 30).value, 30n);
    const withId = { $id: 'https://example.com/n', ...schema };
    assert.equal(validateAndConvert(ajv, withId, 3).value, 3);
    assert.equal(validateAndConvert(ajv, 'https://example.com/n', 30).value, 30n);
  });

  test('CONVERT_APPLY_ONCE: the same subschema twice at a location applies once', () => {
    // Applied again, A would get the Date of the first application, an object for Ajv, and choose the regexp branch.
    const A = { anyOf: [{ type: 'string', format: 'date-time', estype: 'date' }, { type: 'object', estype: 'regexp' }] };
    for (const schema of [{ allOf: [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/A' }], $defs: { A } }, { $ref: '#/$defs/A', $defs: { A } }]) {
      const out = validateAndConvert(make(), schema, iso);
      assert.ok(out.value instanceof Date && out.value.toISOString() === iso, JSON.stringify(out.errors));
    }
    const D = { if: { type: 'string' }, then: { estype: 'date' }, else: { estype: 'regexp' } };
    const conditional = validateAndConvert(make(), { allOf: [{ $ref: '#/$defs/D' }, { $ref: '#/$defs/D' }], $defs: { D } }, iso);
    assert.ok(conditional.value instanceof Date, JSON.stringify(conditional.errors));
  });

  test('Ajv decides the branches under a relative $id (F-8cfd022644)', () => {
    // The approximate check ignores pattern and would choose the date branch for "x" (CONVERT_FAIL).
    const oneOf = [{ estype: 'date', type: 'string', pattern: '^\\d' }, { type: 'string', not: { pattern: '^\\d' } }];
    const ajv = make();
    for (const id of [undefined, 'https://ex.test/order', 'order', 'a/b.json', '../x']) {
      const schema = id === undefined ? { oneOf } : { $id: id, oneOf };
      const out = validateAndConvert(ajv, schema, 'x');
      assert.equal(out.value, 'x', `${id}: ${JSON.stringify(out.errors)}`);
    }
    assert.equal(validateAndConvert(ajv, 'order', 'x').value, 'x');
    const dated = validateAndConvert(ajv, 'a/b.json', iso);
    assert.ok(dated.value instanceof Date && dated.value.toISOString() === iso, JSON.stringify(dated.errors));
  });

  test('Ajv decides the branches of a subschema named by a key with a fragment (F-8cfd022644)', () => {
    const oneOf = [{ estype: 'date', type: 'string', pattern: '^\\d' }, { type: 'string', not: { pattern: '^\\d' } }];
    const ajv = make();
    ajv.addSchema({ $id: 'https://ex.test/d', $defs: { u: { oneOf } } });
    ajv.addSchema({ $id: 'rel', $defs: { u: { oneOf } } });
    ajv.addSchema({ $defs: { u: { oneOf } } }, 'plain-key');
    for (const key of ['https://ex.test/d#/$defs/u', 'rel#/$defs/u', 'plain-key#/$defs/u']) {
      assert.equal(validateAndConvert(ajv, key, 'x').value, 'x', key);
      assert.ok(validateAndConvert(ajv, key, iso).value instanceof Date, key);
    }
    const loose = estype(new Ajv2020({ strict: false }));
    loose.addSchema({ $id: 'https://ex.test/a', $defs: { u: { $anchor: 'u', oneOf } } });
    assert.equal(validateAndConvert(loose, 'https://ex.test/a#u', 'x').value, 'x');
  });

  test('Ajv decides if/then/else and contains under a relative $id', () => {
    const ajv = make();
    const conditional = { $id: 'cond', if: { type: 'string', pattern: '^\\d' }, then: { estype: 'date' } };
    assert.equal(validateAndConvert(ajv, conditional, 'x').value, 'x');
    assert.ok(validateAndConvert(ajv, 'cond', iso).value instanceof Date);
    const list = { $id: 'list', type: 'array', contains: { type: 'string', pattern: '^\\d', estype: 'date' } };
    const out = validateAndConvert(ajv, list, ['x', iso]) as { value: unknown[] };
    assert.equal(out.value[0], 'x');
    assert.ok(out.value[1] instanceof Date);
  });

  test('references to schemas added to Ajv', () => {
    const ajv = make();
    ajv.addSchema({ $id: 'https://example.com/money', properties: { at: { estype: 'date' } } });
    assert.deepEqual(validateAndConvert(ajv, { $ref: 'https://example.com/money' }, { at: iso }).value, { at: new Date(iso) });
  });

  test('unknown key or ref throws', () => {
    assert.throws(() => validateAndConvert(make(), 'https://example.com/none', 1), /no schema/);
  });
});
