import { assert, harness } from '../../../test-support/harness.ts';
import {
  DEFINITIONS_ID,
  DIALECT_URI,
  ES_TYPES,
  META_SCHEMA_URI,
  compile,
  conformance,
  createIndex,
  definitionRef,
  definitionType,
  definitions,
  dialectMetaSchema,
  indexDocument,
  resolveRef,
  vocabularyMetaSchema,
  VOCABULARY_URI,
} from '../src/index.ts';

const { describe, test } = harness(import.meta.url);

describe('definitions document', () => {
  test('DEFS_DOCUMENT: $id, 2020-12 and one compiled entry per ES type', () => {
    assert.equal(definitions.$id, 'https://lingodata.dev/estype/defs/0.1');
    assert.equal(definitions.$schema, 'https://json-schema.org/draft/2020-12/schema');
    const defs = definitions.$defs as Record<string, unknown>;
    assert.deepEqual(Object.keys(defs), [...ES_TYPES]);
    for (const t of ES_TYPES) assert.deepEqual(defs[t], compile({ estype: t }), t);
  });

  test('the document is frozen', () => {
    assert.ok(Object.isFrozen(definitions));
    assert.ok(Object.isFrozen((definitions.$defs as Record<string, object>).date));
  });

  test('definitionRef and definitionType', () => {
    assert.equal(definitionRef('date'), `${DEFINITIONS_ID}#/$defs/date`);
    assert.equal(definitionType(definitionRef('numberDecimal')), 'numberDecimal');
    assert.equal(definitionType(`${DEFINITIONS_ID}#/$defs/acme.money`), undefined);
    assert.equal(definitionType('https://example.com/defs#/$defs/date'), undefined);
  });
});

describe('meta-schemas', () => {
  test('ESTYPE_VOCABULARY_URI, ESTYPE_META_SCHEMA_URI, ESTYPE_DIALECT_URI', () => {
    assert.equal(VOCABULARY_URI, 'https://lingodata.dev/estype/vocab/0.1');
    assert.equal(META_SCHEMA_URI, 'https://lingodata.dev/estype/meta/0.1');
    assert.equal(DIALECT_URI, 'https://lingodata.dev/estype/schema/0.1');
    assert.equal(vocabularyMetaSchema.$id, META_SCHEMA_URI);
    assert.equal(dialectMetaSchema.$id, DIALECT_URI);
  });

  test('ESTYPE_DIALECT_VOCABULARY: the vocabulary is declared with false', () => {
    assert.equal((dialectMetaSchema.$vocabulary as Record<string, boolean>)[VOCABULARY_URI], false);
    assert.equal((vocabularyMetaSchema.$vocabulary as Record<string, boolean>)[VOCABULARY_URI], false);
    assert.equal((dialectMetaSchema.$vocabulary as Record<string, boolean>)['https://json-schema.org/draft/2020-12/vocab/core'], true);
  });
});

describe('resolve', () => {
  test('$id, anchors and pointers', () => {
    const doc = {
      $id: 'https://example.com/root',
      $defs: {
        a: { $id: 'item', $anchor: 'x', type: 'string' },
        b: { type: 'integer' },
      },
    };
    const index = createIndex();
    assert.equal(indexDocument(index, doc), 'https://example.com/root');
    assert.equal(resolveRef(index, '#/$defs/b', 'https://example.com/root')?.schema, doc.$defs.b);
    assert.equal(resolveRef(index, 'item', 'https://example.com/root')?.schema, doc.$defs.a);
    assert.equal(resolveRef(index, 'item#x', 'https://example.com/root')?.schema, doc.$defs.a);
    assert.equal(resolveRef(index, 'https://example.com/root#/$defs/a', 'urn:other:x')?.base, 'https://example.com/item');
    assert.equal(resolveRef(index, '#/$defs/missing', 'https://example.com/root'), undefined);
    assert.deepEqual(index.locationOf.get(doc.$defs.a), { document: 'https://example.com/root', pointer: '/$defs/a' });
  });
});

describe('conformance', () => {
  test('CONFORMANCE_DECLARE: Compiler with every ES type', () => {
    assert.equal(conformance.level, 'Compiler');
    assert.equal(conformance.spec, 'estype');
    assert.equal(conformance.specVersion, '0.1.0');
    assert.deepEqual([...conformance.types], [...ES_TYPES]);
    assert.equal(conformance.applicationTypes, true);
  });
});
