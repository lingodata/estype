import { DIALECT_URI, ES_TYPES, EXCLUDED_TYPES, JSON_SCHEMA_2020_12, META_SCHEMA_URI, VOCABULARY_URI, deepFreeze } from './constants.ts';
import type { SchemaObject } from './json.ts';

const VOCAB_2020_12 = ['core', 'applicator', 'unevaluated', 'validation', 'meta-data', 'format-annotation', 'content'].map(
  (v) => `https://json-schema.org/draft/2020-12/vocab/${v}`,
);

/**
 * Meta-schema of the ESType vocabulary (`ESTYPE_META_SCHEMA_URI`): describes
 * the `estype` keyword (`ESTYPE_KEYWORD`, `ESTYPE_EXCLUDED`). Like the
 * vocabulary meta-schemas of 2020-12, it is meant to be combined in a dialect
 * meta-schema (see `dialectMetaSchema`). It declares the vocabulary with
 * `false`, like the dialect (`ESTYPE_DIALECT_VOCABULARY`), so a validator that
 * does not know ESType still processes schemas that use it.
 */
export const vocabularyMetaSchema: Readonly<SchemaObject> = deepFreeze({
  $schema: JSON_SCHEMA_2020_12,
  $id: META_SCHEMA_URI,
  $vocabulary: { [VOCABULARY_URI]: false },
  $dynamicAnchor: 'meta',
  title: 'ESType vocabulary meta-schema',
  type: ['object', 'boolean'],
  properties: {
    estype: {
      type: 'string',
      not: { enum: [...EXCLUDED_TYPES] },
      anyOf: [{ enum: [...ES_TYPES] }, { pattern: '^[^$.][^.]*(?:\\.[^.]+)+$' }],
    },
  },
});

/**
 * Dialect meta-schema (`ESTYPE_DIALECT_URI`): JSON Schema 2020-12 plus the
 * ESType vocabulary, declared in `$vocabulary` with `false`
 * (`ESTYPE_DIALECT_VOCABULARY`): a validator that does not know ESType still
 * processes schemas of the dialect and treats `estype` as an annotation
 * (JSON Schema Core, section 8.1.2). Schemas that use `estype` may declare it
 * in `$schema`.
 */
export const dialectMetaSchema: Readonly<SchemaObject> = deepFreeze({
  $schema: JSON_SCHEMA_2020_12,
  $id: DIALECT_URI,
  $vocabulary: Object.fromEntries([...VOCAB_2020_12.map((v) => [v, true]), [VOCABULARY_URI, false]]),
  $dynamicAnchor: 'meta',
  title: 'JSON Schema 2020-12 with the ESType vocabulary',
  allOf: [{ $ref: JSON_SCHEMA_2020_12 }, { $ref: META_SCHEMA_URI }],
});
