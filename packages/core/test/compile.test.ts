import { assert, harness } from '../../../test-support/harness.ts';
import { DEFAULT_PLAIN_SCHEMAS, DEFINITIONS_ID, EstypeError, checkSchema, compile, ecsonBranch, isCompiledEstype, plainBranch } from '../src/index.ts';

const { describe, test } = harness(import.meta.url);

function error(fn: () => unknown): EstypeError {
  try {
    fn();
  } catch (e) {
    if (e instanceof EstypeError) return e;
    throw e;
  }
  throw new Error('expected EstypeError');
}

const dateBranch = { type: 'object', required: ['$date'], properties: { $date: true }, additionalProperties: false };

describe('compile', () => {
  test('example of section 2', () => {
    const out = compile({ title: 'Created at', type: 'string', format: 'date-time', estype: 'date' });
    assert.deepEqual(out, {
      title: 'Created at',
      estype: 'date',
      oneOf: [
        dateBranch,
        { allOf: [{ type: 'string', format: 'date-time' }, { not: dateBranch }] },
      ],
    });
    // outside keywords keep their order, oneOf comes last
    assert.deepEqual(Object.keys(out as object), ['title', 'estype', 'oneOf']);
  });

  test('COMPILE_ECSON_BRANCH: tag with $, one required property, additionalProperties false', () => {
    assert.deepEqual(ecsonBranch('acme.money'), {
      type: 'object',
      required: ['$acme.money'],
      properties: { '$acme.money': true },
      additionalProperties: false,
    });
  });

  test('COMPILE_PLAIN_BRANCH: default plain schema when nothing is declared', () => {
    for (const [t, plain] of Object.entries(DEFAULT_PLAIN_SCHEMAS)) {
      assert.deepEqual(compile({ estype: t }), { estype: t, oneOf: [ecsonBranch(t), { allOf: [plain, { not: ecsonBranch(t) }] }] }, t);
    }
  });

  test('COMPILE_PLAIN_BRANCH: declared schema replaces the default, without outside keywords', () => {
    assert.deepEqual(compile({ estype: 'bigint', type: 'string', pattern: '^[0-9]+$', description: 'd' }), {
      estype: 'bigint',
      description: 'd',
      oneOf: [ecsonBranch('bigint'), plainBranch('bigint', { type: 'string', pattern: '^[0-9]+$' })],
    });
  });

  test('COMPILE_OUTSIDE_KEYWORDS: all of them stay outside', () => {
    const outside = {
      $id: 'https://example.com/at',
      $anchor: 'at',
      $dynamicAnchor: 'dyn',
      $defs: { x: { type: 'string' } },
      $comment: 'c',
      title: 't',
      description: 'd',
      default: '2026-01-01T00:00:00.000Z',
      deprecated: false,
      readOnly: true,
      writeOnly: false,
      examples: ['2026-01-01T00:00:00.000Z'],
    };
    const out = compile({ ...outside, estype: 'date', minLength: 1 }) as Record<string, unknown>;
    assert.deepEqual(out, { ...outside, estype: 'date', oneOf: [dateBranch, plainBranch('date', { minLength: 1 })] });
  });

  test('COMPILE_OUTSIDE_KEYWORDS: only outside keywords means the default plain schema', () => {
    assert.deepEqual(compile({ estype: 'plaindate', title: 'Birthday' }), {
      estype: 'plaindate',
      title: 'Birthday',
      oneOf: [ecsonBranch('plaindate'), plainBranch('plaindate', { type: 'string', format: 'date' })],
    });
  });

  test('COMPILE_NO_DEFAULT: application type without declared schema fails', () => {
    const e = error(() => compile({ properties: { price: { estype: 'acme.money', title: 'Price' } } }));
    assert.equal(e.code, 'COMPILE_NO_DEFAULT');
    assert.deepEqual(e.path, ['properties', 'price']);
  });

  test('COMPILE_NO_DEFAULT: application type with declared schema compiles', () => {
    const plain = { type: 'object', required: ['amount', 'currency'] };
    assert.deepEqual(compile({ estype: 'acme.money', ...plain }), { estype: 'acme.money', oneOf: [ecsonBranch('acme.money'), plainBranch('acme.money', plain)] });
  });

  test('COMPILE_REWRITE: nested subschemas, children first', () => {
    const out = compile({
      type: 'object',
      properties: {
        tags: { estype: 'set', type: 'array', items: { estype: 'date' } },
        estype: { type: 'string' },
      },
      $defs: { when: { estype: 'instant' } },
      prefixItems: [{ estype: 'bigint' }],
      anyOf: [{ estype: 'bigint' }, { type: 'null' }],
    });
    assert.deepEqual(out, {
      type: 'object',
      properties: {
        tags: {
          estype: 'set',
          oneOf: [
            ecsonBranch('set'),
            plainBranch('set', { type: 'array', items: { estype: 'date', oneOf: [dateBranch, plainBranch('date', DEFAULT_PLAIN_SCHEMAS.date!)] } }),
          ],
        },
        estype: { type: 'string' },
      },
      $defs: { when: { estype: 'instant', oneOf: [ecsonBranch('instant'), plainBranch('instant', DEFAULT_PLAIN_SCHEMAS.instant!)] } },
      prefixItems: [{ estype: 'bigint', oneOf: [ecsonBranch('bigint'), plainBranch('bigint', { type: 'integer' })] }],
      anyOf: [{ estype: 'bigint', oneOf: [ecsonBranch('bigint'), plainBranch('bigint', { type: 'integer' })] }, { type: 'null' }],
    });
  });

  test('data keywords are never compiled', () => {
    const schema = { const: { estype: 'date' }, enum: [{ estype: 'date' }], default: { estype: 'x' }, examples: [{ estype: 'date' }] };
    assert.deepEqual(compile(schema), schema);
  });

  test('COMPILE_IDEMPOTENT: compiling a compiled schema changes nothing', () => {
    const schemas = [
      { title: 'Created at', type: 'string', format: 'date-time', estype: 'date' },
      { properties: { tags: { estype: 'set', items: { estype: 'date' } } } },
      { estype: 'bigint', oneOf: [{ type: 'string' }, { type: 'integer' }] },
      { estype: 'acme.money', type: 'object' },
    ];
    for (const s of schemas) {
      const once = compile(s);
      assert.deepEqual(compile(once), once);
    }
  });

  test('declared oneOf that is not the produced one becomes the plain branch', () => {
    const out = compile({ estype: 'bigint', oneOf: [{ type: 'string' }, { type: 'integer' }] });
    assert.deepEqual(out, { estype: 'bigint', oneOf: [ecsonBranch('bigint'), plainBranch('bigint', { oneOf: [{ type: 'string' }, { type: 'integer' }] })] });
  });

  test('COMPILE_DETECT: isCompiledEstype', () => {
    assert.ok(isCompiledEstype(compile({ estype: "date" }) as Record<string, unknown>));
    assert.ok(!isCompiledEstype({ estype: 'date' }));
    assert.ok(!isCompiledEstype({ estype: 'date', type: 'string', oneOf: [dateBranch, plainBranch('date', {})] }));
    // The plain branch of the earlier form (without the exclusion) is not the produced one.
    assert.ok(!isCompiledEstype({ estype: 'date', oneOf: [dateBranch, { type: 'string' }] }));
    assert.ok(!isCompiledEstype({ estype: 'date', oneOf: [dateBranch, { allOf: [{ type: 'string' }, { not: ecsonBranch('instant') }] }] }));
  });

  test('never mutates the input', () => {
    const input = { properties: { a: { estype: 'date', type: 'string' } } };
    const copy = structuredClone(input);
    compile(input);
    assert.deepEqual(input, copy);
  });

  test('boolean schemas are returned as they are', () => {
    assert.equal(compile(true), true);
    assert.deepEqual(compile({ properties: { a: false } }), { properties: { a: false } });
  });

  test('COMPILE_OUTSIDE_KEYWORDS: $schema and $vocabulary stay outside', () => {
    const out = compile({ $schema: 'https://json-schema.org/draft/2020-12/schema', estype: 'date' });
    assert.deepEqual(out, {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      estype: 'date',
      oneOf: [dateBranch, plainBranch('date', DEFAULT_PLAIN_SCHEMAS.date!)],
    });
  });

  test('ESTYPE_KEYWORD and ESTYPE_EXCLUDED surface with the schema path', () => {
    let e = error(() => compile({ items: { estype: '$date' } }));
    assert.equal(e.code, 'ESTYPE_KEYWORD');
    assert.deepEqual(e.path, ['items']);
    e = error(() => compile({ properties: { a: { estype: 'undefined' } } }));
    assert.equal(e.code, 'ESTYPE_EXCLUDED');
    assert.deepEqual(e.path, ['properties', 'a']);
  });

  test('schemas that are not objects or booleans fail', () => {
    assert.equal(error(() => compile(1 as never)).code, 'SCHEMA_INVALID');
  });
});

describe('checkSchema: ESTYPE_SUBSCHEMA', () => {
  test('estype with $ref to a definition fails', () => {
    const e = error(() => checkSchema({ properties: { a: { estype: 'date', $ref: `${DEFINITIONS_ID}#/$defs/date` } } }));
    assert.equal(e.code, 'ESTYPE_SUBSCHEMA');
    assert.deepEqual(e.path, ['properties', 'a']);
  });

  test('estype with local $ref to a subschema with estype fails', () => {
    const e = error(() => checkSchema({ $defs: { d: { estype: 'date' } }, properties: { a: { estype: 'date', $ref: '#/$defs/d' } } }));
    assert.equal(e.code, 'ESTYPE_SUBSCHEMA');
    assert.equal(error(() => checkSchema({ $defs: { d: { $anchor: 'd', estype: 'date' } }, properties: { a: { estype: 'instant', $ref: '#d' } } })).code, 'ESTYPE_SUBSCHEMA');
  });

  test('estype with $ref to a $ref-only definition fails', () => {
    const e = error(() => checkSchema({ $defs: { d: { $ref: `${DEFINITIONS_ID}#/$defs/date` } }, properties: { a: { estype: 'date', $ref: '#/$defs/d' } } }));
    assert.equal(e.code, 'ESTYPE_SUBSCHEMA');
  });

  test('estype with $ref to a subschema without estype is fine', () => {
    checkSchema({ $defs: { s: { type: 'string', format: 'date-time' } }, properties: { a: { estype: 'date', $ref: '#/$defs/s' } } });
    checkSchema({ properties: { a: { estype: 'date', $ref: 'https://example.com/unknown' } } });
  });

  test('compile runs the same check', () => {
    assert.equal(error(() => compile({ estype: 'date', $ref: `${DEFINITIONS_ID}#/$defs/instant` })).code, 'ESTYPE_SUBSCHEMA');
  });
});

describe('checkSchema: ESTYPE_CONFLICT (COMPILE_INVALID_ESTYPE)', () => {
  test('different estype values in allOf fail', () => {
    const e = error(() => compile({ properties: { a: { allOf: [{ estype: 'date' }, { estype: 'bigint' }] } } }));
    assert.equal(e.code, 'ESTYPE_CONFLICT');
    assert.equal(e.category, 'malformed');
    assert.deepEqual(e.path, ['properties', 'a']);
  });

  test('estype next to an allOf entry with another estype fails', () => {
    assert.equal(error(() => compile({ estype: 'date', allOf: [{ estype: 'instant' }] })).code, 'ESTYPE_CONFLICT');
  });

  test('example of section 1: through allOf and $ref', () => {
    const e = error(() => compile({ estype: 'date', allOf: [{ $ref: '#/$defs/n' }], $defs: { n: { estype: 'bigint' } } }));
    assert.equal(e.code, 'ESTYPE_CONFLICT');
    assert.deepEqual(e.path, []);
  });

  test('through $ref chains, anchors and the definitions document', () => {
    assert.equal(error(() => checkSchema({ allOf: [{ $ref: '#/$defs/a' }, { estype: 'bigint' }], $defs: { a: { $ref: '#/$defs/b' }, b: { estype: 'date' } } })).code, 'ESTYPE_CONFLICT');
    assert.equal(error(() => checkSchema({ allOf: [{ $ref: '#d' }, { estype: 'bigint' }], $defs: { d: { $anchor: 'd', estype: 'date' } } })).code, 'ESTYPE_CONFLICT');
    assert.equal(error(() => checkSchema({ allOf: [{ $ref: `${DEFINITIONS_ID}#/$defs/date` }, { estype: 'bigint' }] })).code, 'ESTYPE_CONFLICT');
    assert.equal(error(() => checkSchema({ allOf: [{ allOf: [{ estype: 'set' }] }, { estype: 'map' }] })).code, 'ESTYPE_CONFLICT');
  });

  test('through documents of options.schemas', () => {
    const other = { $id: 'https://example.com/n', estype: 'bigint' };
    assert.equal(error(() => checkSchema({ allOf: [{ $ref: 'https://example.com/n' }, { estype: 'date' }] }, { schemas: [other] })).code, 'ESTYPE_CONFLICT');
    checkSchema({ allOf: [{ $ref: 'https://example.com/n' }, { estype: 'date' }] });
  });

  test('anyOf, oneOf and not are alternatives, not the same value', () => {
    compile({ anyOf: [{ estype: 'date' }, { estype: 'bigint' }] });
    compile({ oneOf: [{ estype: 'date' }, { estype: 'bigint' }] });
    compile({ estype: 'date', not: { estype: 'bigint' } });
    compile({ allOf: [{ anyOf: [{ estype: 'date' }, { type: 'null' }] }, { anyOf: [{ estype: 'bigint' }, { type: 'null' }] }] });
  });

  test('the same estype twice, different values and compiled schemas are fine', () => {
    compile({ allOf: [{ estype: 'date' }, { estype: 'date' }] });
    compile({ properties: { a: { estype: 'date' }, b: { estype: 'bigint' } } });
    const once = compile({ allOf: [{ estype: 'date' }, { type: 'string' }], properties: { n: { estype: 'bigint' } } });
    assert.deepEqual(compile(once), once);
  });

  test('a malformed estype is reported before a conflict', () => {
    assert.equal(error(() => compile({ allOf: [{ estype: 'date' }, { estype: '$bigint' }] })).code, 'ESTYPE_KEYWORD');
  });

  test('$ref cycles end', () => {
    compile({ $defs: { a: { allOf: [{ $ref: '#/$defs/b' }] }, b: { allOf: [{ $ref: '#/$defs/a' }], estype: 'date' } } });
  });
});
